import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { logger } from 'firebase-functions'
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https'
import Stripe from 'stripe'
import {
  STRIPE_SECRET_KEY,
  STRIPE_WEBHOOK_SECRET,
  aiMonthlyLimit,
  billingEnabled,
  effectivePlan,
  proStatus,
  secretValue,
  stripePriceId,
  usageMonthKey,
} from './plan'
import { EMAIL_API_KEY, emailEnabled } from './email'
import { db, isEmulator, onlyKeys, payloadRecord, requireActiveMember, requireUid, requiredId } from './shared'

const BILLING_NOT_READY = 'LitSync Pro is coming soon. Subscribing is not open yet.'

/** Built only inside handlers, and only once Stripe has been connected. */
function stripeClient(): Stripe {
  const key = secretValue(STRIPE_SECRET_KEY)
  if (!key) throw new HttpsError('failed-precondition', BILLING_NOT_READY)
  return new Stripe(key)
}

/** Accepts a plain https origin (or a local address while testing) and returns it without a trailing slash. */
function returnOrigin(value: unknown): string {
  const invalid = new HttpsError('invalid-argument', 'We could not work out where to send you back to. Please reload the page and try again.')
  if (typeof value !== 'string' || value.length > 200) throw invalid
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw invalid
  }
  const local = isEmulator() && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)
  if (url.protocol !== 'https:' && !local) throw invalid
  if (url.username || url.password || url.origin !== value.replace(/\/$/, '')) throw invalid
  return url.origin
}

async function requireOwner(clubId: string, uid: string) {
  const membership = await requireActiveMember(clubId, uid)
  if (membership.role !== 'owner') {
    throw new HttpsError('permission-denied', 'Only the club owner can manage the club\'s plan.')
  }
  return membership
}

export const billingStatus = onCall({ secrets: [STRIPE_SECRET_KEY, EMAIL_API_KEY] }, async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['clubId'])
  const clubId = requiredId(data.clubId, 'Club ID')
  const { club } = await requireActiveMember(clubId, uid)
  const usageSnapshot = await db.doc(`clubs/${clubId}/usage/${usageMonthKey()}`).get()
  const aiCount = usageSnapshot.data()?.aiCount
  const plan = effectivePlan(club)
  const enabled = billingEnabled()
  const renewsAt = enabled && plan === 'pro' && club.planRenewsAt instanceof Timestamp
    ? club.planRenewsAt.toDate().toISOString()
    : null

  return {
    plan,
    billingEnabled: enabled,
    aiUsed: typeof aiCount === 'number' && aiCount > 0 ? Math.floor(aiCount) : 0,
    aiLimit: aiMonthlyLimit(plan),
    renewsAt,
    emailEnabled: emailEnabled(),
  }
})

export const createCheckoutSession = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['clubId', 'origin'])
  const clubId = requiredId(data.clubId, 'Club ID')
  const origin = returnOrigin(data.origin)
  const { club } = await requireOwner(clubId, uid)
  if (!billingEnabled()) throw new HttpsError('failed-precondition', BILLING_NOT_READY)
  if (effectivePlan(club) === 'pro') {
    throw new HttpsError('failed-precondition', 'Your club already has LitSync Pro.')
  }

  const stripe = stripeClient()
  const billingRef = db.doc(`clubs/${clubId}/private/billing`)
  try {
    const existingCustomerId = (await billingRef.get()).data()?.stripeCustomerId
    let customerId = typeof existingCustomerId === 'string' ? existingCustomerId : ''
    if (!customerId) {
      const email = typeof request.auth?.token.email === 'string' ? request.auth.token.email : undefined
      const customer = await stripe.customers.create({
        name: typeof club.name === 'string' ? club.name.slice(0, 80) : undefined,
        email,
        metadata: { clubId },
      })
      customerId = customer.id
      await billingRef.set({ stripeCustomerId: customerId, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
    }
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      client_reference_id: clubId,
      line_items: [{ price: stripePriceId(), quantity: 1 }],
      metadata: { clubId },
      subscription_data: { metadata: { clubId } },
      allow_promotion_codes: true,
      success_url: `${origin}/settings?billing=success`,
      cancel_url: `${origin}/settings?billing=cancelled`,
    })
    if (!session.url) throw new Error('Stripe returned no checkout address.')
    return { url: session.url }
  } catch (cause) {
    logger.error('Checkout session could not be created.', { clubId, reason: cause instanceof Error ? cause.message : 'unknown' })
    throw new HttpsError('aborted', 'We could not open the payment page just now. Please try again in a moment.')
  }
})

export const createBillingPortalSession = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['clubId', 'origin'])
  const clubId = requiredId(data.clubId, 'Club ID')
  const origin = returnOrigin(data.origin)
  await requireOwner(clubId, uid)
  if (!billingEnabled()) throw new HttpsError('failed-precondition', BILLING_NOT_READY)

  const customerId = (await db.doc(`clubs/${clubId}/private/billing`).get()).data()?.stripeCustomerId
  if (typeof customerId !== 'string' || !customerId) {
    throw new HttpsError('failed-precondition', 'This club has no payment details yet. Upgrade to LitSync Pro first.')
  }
  const stripe = stripeClient()
  try {
    const session = await stripe.billingPortal.sessions.create({ customer: customerId, return_url: `${origin}/settings` })
    return { url: session.url }
  } catch (cause) {
    logger.error('Billing portal session could not be created.', { clubId, reason: cause instanceof Error ? cause.message : 'unknown' })
    throw new HttpsError('aborted', 'We could not open the payment page just now. Please try again in a moment.')
  }
})

function metadataClubId(metadata: Stripe.Metadata | null | undefined): string {
  const clubId = metadata?.clubId
  return typeof clubId === 'string' && clubId.length > 0 && clubId.length <= 128 && !clubId.includes('/') ? clubId : ''
}

/**
 * Copies a subscription's current state from Stripe onto the club. The
 * subscription is always re-read from Stripe, so webhook events arriving late
 * or out of order can never leave the club on a stale plan.
 */
async function syncSubscription(stripe: Stripe, subscriptionId: string, fallbackClubId: string) {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId)
  const clubId = metadataClubId(subscription.metadata) || fallbackClubId
  if (!clubId) {
    logger.warn('Ignored a subscription that is not linked to a club.', { subscriptionId })
    return
  }
  const clubRef = db.doc(`clubs/${clubId}`)
  const billingRef = clubRef.collection('private').doc('billing')
  const periodEnds = subscription.items.data.map((item) => item.current_period_end).filter((value) => typeof value === 'number')
  const renewsAt = periodEnds.length > 0 ? Timestamp.fromMillis(Math.min(...periodEnds) * 1000) : null
  const customerId = typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id
  const ended = ['canceled', 'incomplete_expired'].includes(subscription.status)

  await db.runTransaction(async (transaction) => {
    const [clubSnapshot, billingSnapshot] = await Promise.all([transaction.get(clubRef), transaction.get(billingRef)])
    const club = clubSnapshot.data()
    if (!club) {
      logger.warn('Ignored a subscription for a club that no longer exists.', { clubId, subscriptionId })
      return
    }
    // An old, ended subscription must not downgrade a club that has since started a new one.
    const currentSubscriptionId = billingSnapshot.data()?.stripeSubscriptionId
    if (ended && typeof currentSubscriptionId === 'string' && currentSubscriptionId !== subscription.id) return

    transaction.set(billingRef, {
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscription.id,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true })
    // Clubs gifted Pro by hand keep it whatever happens to a subscription.
    const gifted = club.plan === 'pro' && club.planSource === 'gift'
    transaction.update(clubRef, {
      ...(gifted ? {} : { plan: proStatus(subscription.status) ? 'pro' : 'free' }),
      planStatus: subscription.status,
      planRenewsAt: renewsAt && !ended ? renewsAt : FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    })
  })
}

export const stripeWebhook = onRequest({ secrets: [STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET] }, async (request, response) => {
  if (request.method !== 'POST') {
    response.status(405).send('Method not allowed')
    return
  }
  const webhookSecret = secretValue(STRIPE_WEBHOOK_SECRET)
  if (!secretValue(STRIPE_SECRET_KEY) || !webhookSecret) {
    response.status(503).send('Billing is not configured')
    return
  }
  const signature = request.headers['stripe-signature']
  if (typeof signature !== 'string') {
    response.status(400).send('Missing signature')
    return
  }

  const stripe = stripeClient()
  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(request.rawBody, signature, webhookSecret)
  } catch {
    response.status(400).send('Invalid signature')
    return
  }

  try {
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object
      const subscriptionId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id
      const clubId = metadataClubId(session.metadata) || metadataClubId({ clubId: session.client_reference_id ?? '' })
      if (session.mode === 'subscription' && subscriptionId) await syncSubscription(stripe, subscriptionId, clubId)
    } else if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
      await syncSubscription(stripe, event.data.object.id, metadataClubId(event.data.object.metadata))
    }
    response.status(200).json({ received: true })
  } catch (cause) {
    logger.error('Stripe webhook could not be processed.', { type: event.type, reason: cause instanceof Error ? cause.message : 'unknown' })
    response.status(500).send('Webhook processing failed')
  }
})
