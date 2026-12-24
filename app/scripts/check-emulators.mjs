import { createRequire } from 'node:module'

const requireFunctions = createRequire(new URL('../functions/package.json', import.meta.url))
const { initializeApp: initializeAdminApp } = requireFunctions('firebase-admin/app')
const { Timestamp, getFirestore } = requireFunctions('firebase-admin/firestore')

const projectId = 'demo-book-club-local'
const apiKey = 'demo-api-key'
const authUrl = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp'
const adminApp = initializeAdminApp({ projectId }, 'lifecycle-smoke-check')
const adminDb = getFirestore(adminApp)

async function createSyntheticAccount(email) {
  const response = await fetch(`${authUrl}?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'synthetic-password-123', returnSecureToken: true }),
  })
  const body = await response.json()
  if (!response.ok || typeof body.idToken !== 'string') {
    throw new Error(`Auth emulator account setup failed: HTTP ${response.status} ${JSON.stringify(body)}`)
  }
  return body.idToken
}

async function callFunction(name, data, idToken) {
  const response = await fetch(`http://127.0.0.1:5001/${projectId}/us-central1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify({ data }),
  })
  const body = await response.json().catch(() => ({}))
  return { response, body }
}

function uidFromIdToken(idToken) {
  const payload = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString('utf8'))
  const uid = payload.user_id ?? payload.sub
  if (typeof uid !== 'string') throw new Error('Synthetic Auth token did not contain a user ID.')
  return uid
}

const ownerToken = await createSyntheticAccount('emulator-owner@example.test')
const firestoreResponse = await fetch(
  `http://127.0.0.1:8080/v1/projects/${projectId}/databases/(default)/documents:runQuery`,
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'emulatorSmokeCheck' }] } }),
  },
)
const firestoreBody = await firestoreResponse.text()
if (firestoreResponse.status !== 403 || !/PERMISSION_DENIED|insufficient permissions/i.test(firestoreBody)) {
  throw new Error(`Firestore emulator did not enforce the fail-closed rules as expected: HTTP ${firestoreResponse.status} ${firestoreBody}`)
}

const unauthenticatedCall = await callFunction('emulatorHealthCheck', {}, undefined)
if (unauthenticatedCall.response.status !== 401 || !/UNAUTHENTICATED/i.test(JSON.stringify(unauthenticatedCall.body))) {
  throw new Error(`Functions emulator did not reject an unauthenticated call: ${JSON.stringify(unauthenticatedCall)}`)
}

const authenticatedCall = await callFunction('emulatorHealthCheck', {}, ownerToken)
if (!authenticatedCall.response.ok || authenticatedCall.body.result?.ok !== true) {
  throw new Error(`Authenticated callable smoke check failed: ${JSON.stringify(authenticatedCall)}`)
}

const createdClub = await callFunction('createClub', {
  name: 'Synthetic Emulator Readers',
  description: 'Temporary emulator-only club.',
  timezone: 'UTC',
}, ownerToken)
const club = createdClub.body.result
if (!createdClub.response.ok || typeof club?.clubId !== 'string' || club.role !== 'owner') {
  throw new Error(`Trusted club creation failed: ${JSON.stringify(createdClub)}`)
}
const secondClub = await callFunction('createClub', { name: 'Synthetic Second Club', timezone: 'UTC' }, ownerToken)
if (!secondClub.response.ok || secondClub.body.result?.clubId === club.clubId || secondClub.body.result?.role !== 'owner') {
  throw new Error(`Multi-club account creation failed: ${JSON.stringify(secondClub)}`)
}

const createdInvite = await callFunction('createClubInvitation', { clubId: club.clubId }, ownerToken)
const invite = createdInvite.body.result
if (!createdInvite.response.ok || typeof invite?.token !== 'string') {
  throw new Error(`Invitation creation failed: ${JSON.stringify(createdInvite)}`)
}

const memberToken = await createSyntheticAccount('emulator-member@example.test')
const memberUid = uidFromIdToken(memberToken)
const redeemedInvite = await callFunction('redeemClubInvitation', { token: invite.token }, memberToken)
if (!redeemedInvite.response.ok || redeemedInvite.body.result?.clubId !== club.clubId) {
  throw new Error(`Invitation redemption failed: ${JSON.stringify(redeemedInvite)}`)
}
const blockedOwnerLeave = await callFunction('leaveClub', { clubId: club.clubId }, ownerToken)
if (blockedOwnerLeave.response.ok || !/transfer ownership/i.test(JSON.stringify(blockedOwnerLeave.body))) {
  throw new Error('An owner unexpectedly left a club while other active members remained.')
}
const blockedAccountDelete = await callFunction('deleteAccount', {}, ownerToken)
if (blockedAccountDelete.response.ok || !/transfer ownership/i.test(JSON.stringify(blockedAccountDelete.body))) {
  throw new Error('Account deletion unexpectedly bypassed the owner-transfer safeguard.')
}

const replayedInvite = await callFunction('redeemClubInvitation', { token: invite.token }, memberToken)
if (replayedInvite.response.ok) {
  throw new Error('Invitation replay unexpectedly succeeded.')
}

const memberInviteAttempt = await callFunction('createClubInvitation', { clubId: club.clubId }, memberToken)
if (memberInviteAttempt.response.ok) {
  throw new Error('A regular member unexpectedly created an invitation.')
}

const contributionTimestamp = Timestamp.now()
await Promise.all([
  adminDb.doc(`clubs/${club.clubId}/books/member-book`).set({
    title: 'Synthetic member book',
    authors: ['Sample author'],
    provider: 'manual',
    createdBy: memberUid,
    createdAt: contributionTimestamp,
    updatedAt: contributionTimestamp,
  }),
  adminDb.doc(`clubs/${club.clubId}/events/member-event`).set({
    title: 'Synthetic member event',
    startsAt: contributionTimestamp,
    timezone: 'UTC',
    venueName: 'Synthetic venue',
    notes: '',
    status: 'scheduled',
    createdBy: memberUid,
    hostUid: memberUid,
    createdAt: contributionTimestamp,
    updatedAt: contributionTimestamp,
  }),
  adminDb.doc(`clubs/${club.clubId}/readingHistory/member-read`).set({
    bookId: 'member-book',
    addedBy: memberUid,
    createdAt: contributionTimestamp,
    updatedAt: contributionTimestamp,
  }),
  adminDb.doc(`clubs/${club.clubId}/recommendations/member-recommendation`).set({
    bookId: 'member-book',
    recommendedBy: memberUid,
    note: 'Synthetic reason',
    status: 'suggested',
    createdAt: contributionTimestamp,
    updatedAt: contributionTimestamp,
  }),
])

// ---- Invitation use limit ----
const wideInvite = await callFunction('createClubInvitation', { clubId: club.clubId, maxUses: 50 }, ownerToken)
if (!wideInvite.response.ok || typeof wideInvite.body.result?.token !== 'string') {
  throw new Error(`A 50-use invitation was rejected: ${JSON.stringify(wideInvite.body)}`)
}
const tooWideInvite = await callFunction('createClubInvitation', { clubId: club.clubId, maxUses: 51 }, ownerToken)
if (tooWideInvite.response.ok) throw new Error('A 51-use invitation unexpectedly succeeded.')

const ownerUid = uidFromIdToken(ownerToken)
const exchangeMemberTokens = [
  await createSyntheticAccount('emulator-exchange-a@example.test'),
  await createSyntheticAccount('emulator-exchange-b@example.test'),
]
for (const token of exchangeMemberTokens) {
  const joined = await callFunction('redeemClubInvitation', { token: wideInvite.body.result.token }, token)
  if (!joined.response.ok) throw new Error(`Multi-use invitation redemption failed: ${JSON.stringify(joined.body)}`)
}
const exchangeMemberUids = exchangeMemberTokens.map(uidFromIdToken)

// ---- updateClub ----
const memberRename = await callFunction('updateClub', { clubId: club.clubId, name: 'Renamed by a member' }, memberToken)
if (memberRename.response.ok) throw new Error('A regular member unexpectedly updated the club.')
const emptyUpdate = await callFunction('updateClub', { clubId: club.clubId }, ownerToken)
if (emptyUpdate.response.ok) throw new Error('updateClub accepted a request with nothing to change.')
const missingBook = await callFunction('updateClub', { clubId: club.clubId, currentBookId: 'no-such-book' }, ownerToken)
if (missingBook.response.ok || missingBook.body.error?.status !== 'NOT_FOUND') {
  throw new Error(`updateClub accepted a book that is not in the club: ${JSON.stringify(missingBook.body)}`)
}
const clubUpdate = await callFunction('updateClub', {
  clubId: club.clubId,
  name: 'Synthetic Renamed Readers',
  description: 'Updated emulator-only description.',
  currentBookId: 'member-book',
}, ownerToken)
if (!clubUpdate.response.ok || clubUpdate.body.result?.updated !== true) {
  throw new Error(`updateClub failed: ${JSON.stringify(clubUpdate.body)}`)
}
const updatedClub = (await adminDb.doc(`clubs/${club.clubId}`).get()).data()
const renamedIndexes = await Promise.all([ownerUid, memberUid, ...exchangeMemberUids].map(
  async (uid) => (await adminDb.doc(`users/${uid}/clubMemberships/${club.clubId}`).get()).data()?.clubNameForSwitcher,
))
if (updatedClub?.name !== 'Synthetic Renamed Readers'
  || updatedClub.description !== 'Updated emulator-only description.'
  || updatedClub.currentBookId !== 'member-book'
  || renamedIndexes.some((name) => name !== 'Synthetic Renamed Readers')) {
  throw new Error('updateClub did not update the club and every member\'s club switcher name.')
}
const clearBook = await callFunction('updateClub', { clubId: club.clubId, currentBookId: null }, ownerToken)
if (!clearBook.response.ok || 'currentBookId' in ((await adminDb.doc(`clubs/${club.clubId}`).get()).data() ?? {})) {
  throw new Error(`updateClub did not clear the current book: ${JSON.stringify(clearBook.body)}`)
}

// ---- setMemberRole ----
const memberPromotesSelf = await callFunction('setMemberRole', { clubId: club.clubId, memberUid: exchangeMemberUids[0], role: 'admin' }, memberToken)
if (memberPromotesSelf.response.ok) throw new Error('A regular member unexpectedly changed a role.')
const ownerSelfRole = await callFunction('setMemberRole', { clubId: club.clubId, memberUid: ownerUid, role: 'member' }, ownerToken)
if (ownerSelfRole.response.ok) throw new Error('The owner unexpectedly changed their own role.')
const badRole = await callFunction('setMemberRole', { clubId: club.clubId, memberUid, role: 'owner' }, ownerToken)
if (badRole.response.ok) throw new Error('setMemberRole unexpectedly granted the owner role.')
const promote = await callFunction('setMemberRole', { clubId: club.clubId, memberUid: exchangeMemberUids[0], role: 'admin' }, ownerToken)
const promotedMember = (await adminDb.doc(`clubs/${club.clubId}/members/${exchangeMemberUids[0]}`).get()).data()
const promotedIndex = (await adminDb.doc(`users/${exchangeMemberUids[0]}/clubMemberships/${club.clubId}`).get()).data()
if (!promote.response.ok || promote.body.result?.updated !== true || promotedMember?.role !== 'admin' || promotedIndex?.role !== 'admin') {
  throw new Error(`setMemberRole did not promote the member everywhere: ${JSON.stringify(promote.body)}`)
}
const adminChangesRole = await callFunction('setMemberRole', { clubId: club.clubId, memberUid, role: 'admin' }, exchangeMemberTokens[0])
if (adminChangesRole.response.ok) throw new Error('An admin unexpectedly changed a role; only the owner may.')
const adminChangesOwner = await callFunction('setMemberRole', { clubId: club.clubId, memberUid: ownerUid, role: 'member' }, exchangeMemberTokens[0])
if (adminChangesOwner.response.ok) throw new Error('An admin unexpectedly changed the owner\'s role.')
const demote = await callFunction('setMemberRole', { clubId: club.clubId, memberUid: exchangeMemberUids[0], role: 'member' }, ownerToken)
if (!demote.response.ok || (await adminDb.doc(`clubs/${club.clubId}/members/${exchangeMemberUids[0]}`).get()).data()?.role !== 'member') {
  throw new Error(`setMemberRole did not demote the member: ${JSON.stringify(demote.body)}`)
}

// ---- billingStatus (Stripe is not connected in the emulator, so clubs are on the free plan and cannot subscribe) ----
const outsiderToken = await createSyntheticAccount('emulator-outsider@example.test')
const outsiderBilling = await callFunction('billingStatus', { clubId: club.clubId }, outsiderToken)
if (outsiderBilling.response.ok) throw new Error('A non-member unexpectedly read the club\'s billing status.')
const billing = await callFunction('billingStatus', { clubId: club.clubId }, memberToken)
const billingResult = billing.body.result
if (!billing.response.ok || billingResult?.plan !== 'free' || billingResult.billingEnabled !== false
  || billingResult.aiUsed !== 0 || billingResult.aiLimit !== 10 || billingResult.renewsAt !== null) {
  throw new Error(`billingStatus returned an unexpected result: ${JSON.stringify(billing.body)}`)
}
const checkout = await callFunction('createCheckoutSession', { clubId: club.clubId, origin: 'http://localhost:5173' }, ownerToken)
if (checkout.response.ok || checkout.body.error?.status !== 'FAILED_PRECONDITION') {
  throw new Error(`Checkout unexpectedly proceeded without Stripe being connected: ${JSON.stringify(checkout.body)}`)
}
const badOrigin = await callFunction('createCheckoutSession', { clubId: club.clubId, origin: 'http://evil.example' }, ownerToken)
if (badOrigin.response.ok || badOrigin.body.error?.status !== 'INVALID_ARGUMENT') {
  throw new Error(`Checkout accepted an untrusted return address: ${JSON.stringify(badOrigin.body)}`)
}
const memberCheckout = await callFunction('createBillingPortalSession', { clubId: club.clubId, origin: 'http://localhost:5173' }, memberToken)
if (memberCheckout.response.ok || memberCheckout.body.error?.status !== 'PERMISSION_DENIED') {
  throw new Error(`A regular member unexpectedly reached billing: ${JSON.stringify(memberCheckout.body)}`)
}
const webhook = await fetch(`http://127.0.0.1:5001/${projectId}/us-central1/stripeWebhook`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ type: 'checkout.session.completed', data: { object: { metadata: { clubId: club.clubId } } } }),
})
if (webhook.ok || (await adminDb.doc(`clubs/${club.clubId}`).get()).data()?.plan !== undefined) {
  throw new Error('An unsigned Stripe webhook was unexpectedly accepted.')
}

// ---- drawExchange ----
// Drawing names is free: every draw below runs on a club with the free plan.
const exchangeRef = adminDb.doc(`clubs/${club.clubId}/exchanges/synthetic-exchange`)
await exchangeRef.set({
  name: 'Synthetic gift exchange',
  budget: '$20',
  exchangeDate: 'Dec 18 meeting',
  notes: '',
  status: 'signup',
  createdBy: ownerUid,
  createdAt: contributionTimestamp,
  updatedAt: contributionTimestamp,
})
const participantRecord = { wishNote: '', joinedAt: contributionTimestamp, updatedAt: contributionTimestamp }
await Promise.all([
  exchangeRef.collection('participants').doc(ownerUid).set(participantRecord),
  exchangeRef.collection('participants').doc(memberUid).set(participantRecord),
  // A leftover sign-up from someone who is not a member must not count or receive an assignment.
  exchangeRef.collection('participants').doc('synthetic-stale-uid').set(participantRecord),
])
const memberDraw = await callFunction('drawExchange', { clubId: club.clubId, exchangeId: 'synthetic-exchange' }, memberToken)
if (memberDraw.response.ok || memberDraw.body.error?.status !== 'PERMISSION_DENIED') {
  throw new Error(`A regular member unexpectedly drew names: ${JSON.stringify(memberDraw.body)}`)
}
const tooFewDraw = await callFunction('drawExchange', { clubId: club.clubId, exchangeId: 'synthetic-exchange' }, ownerToken)
if (tooFewDraw.response.ok || tooFewDraw.body.error?.status !== 'FAILED_PRECONDITION' || !/at least 3/i.test(tooFewDraw.body.error?.message ?? '')) {
  throw new Error(`A draw with fewer than 3 participants was not rejected: ${JSON.stringify(tooFewDraw.body)}`)
}
if ((await exchangeRef.get()).data()?.status !== 'signup' || !(await exchangeRef.collection('assignments').get()).empty) {
  throw new Error('A rejected draw still changed the gift exchange.')
}
await Promise.all(exchangeMemberUids.map((uid) => exchangeRef.collection('participants').doc(uid).set(participantRecord)))
const giverUids = [ownerUid, memberUid, ...exchangeMemberUids]
const draw = await callFunction('drawExchange', { clubId: club.clubId, exchangeId: 'synthetic-exchange' }, ownerToken)
if (!draw.response.ok || draw.body.result?.drawn !== true || draw.body.result.participantCount !== giverUids.length) {
  throw new Error(`drawExchange failed: ${JSON.stringify(draw.body)}`)
}
const assignments = await exchangeRef.collection('assignments').get()
const drawnGivers = assignments.docs.map((entry) => entry.id).sort()
const drawnRecipients = assignments.docs.map((entry) => entry.data().recipientUid).sort()
const expectedUids = [...giverUids].sort()
if (JSON.stringify(drawnGivers) !== JSON.stringify(expectedUids)
  || JSON.stringify(drawnRecipients) !== JSON.stringify(expectedUids)
  || assignments.docs.some((entry) => entry.id === entry.data().recipientUid)) {
  throw new Error('The draw was not a valid match: everyone must give once, receive once, and never draw themself.')
}
const drawnExchange = (await exchangeRef.get()).data()
if (drawnExchange?.status !== 'drawn' || !(drawnExchange.drawnAt instanceof Timestamp)
  || (await exchangeRef.collection('participants').doc('synthetic-stale-uid').get()).exists) {
  throw new Error('The draw did not mark the exchange as drawn and tidy away the stale sign-up.')
}
const secondDraw = await callFunction('drawExchange', { clubId: club.clubId, exchangeId: 'synthetic-exchange' }, ownerToken)
if (secondDraw.response.ok) throw new Error('Names were unexpectedly drawn twice for the same exchange.')
// Repeat the draw many times on fresh exchanges to make sure nobody ever draws themself.
for (let round = 0; round < 15; round += 1) {
  const roundRef = adminDb.doc(`clubs/${club.clubId}/exchanges/synthetic-round-${round}`)
  await roundRef.set({ ...drawnExchange, status: 'signup', drawnAt: null })
  await Promise.all(giverUids.slice(0, 3).map((uid) => roundRef.collection('participants').doc(uid).set(participantRecord)))
  const roundDraw = await callFunction('drawExchange', { clubId: club.clubId, exchangeId: roundRef.id }, ownerToken)
  const roundAssignments = await roundRef.collection('assignments').get()
  const recipients = new Set(roundAssignments.docs.map((entry) => entry.data().recipientUid))
  if (!roundDraw.response.ok || roundAssignments.size !== 3 || recipients.size !== 3
    || roundAssignments.docs.some((entry) => entry.id === entry.data().recipientUid || !giverUids.slice(0, 3).includes(entry.data().recipientUid))) {
    throw new Error(`Repeated draw ${round} produced an invalid match: ${JSON.stringify(roundDraw.body)}`)
  }
  await adminDb.recursiveDelete(roundRef)
}

// ---- A club given Pro by hand gets the larger AI allowance ----
await adminDb.doc(`clubs/${club.clubId}`).update({ plan: 'pro', planSource: 'gift' })
const giftedBilling = await callFunction('billingStatus', { clubId: club.clubId }, memberToken)
if (giftedBilling.body.result?.plan !== 'pro' || giftedBilling.body.result.aiLimit !== 300) {
  throw new Error(`A gifted club was not treated as Pro: ${JSON.stringify(giftedBilling.body)}`)
}

// ---- aiAssist (no AI key in the emulator, so demo answers are built from the club's real data) ----
await adminDb.doc(`clubs/${club.clubId}/members/${memberUid}`).update({
  favoriteStores: ['Synthetic Bookshop'],
  wishlist: ['Peanut brittle', 'Reading lamp'],
  giftAvoid: ['Peanut'],
  favoriteTreats: ['Shortbread'],
})
await adminDb.doc(`clubs/${club.clubId}/reviews/member-book_${memberUid}`).set({
  bookId: 'member-book',
  uid: memberUid,
  rating: 5,
  updatedAt: contributionTimestamp,
})
const usageMonth = new Date().toISOString().slice(0, 7)
const usageRef = adminDb.doc(`clubs/${club.clubId}/usage/${usageMonth}`)
const isText = (value) => typeof value === 'string' && value.trim().length > 0
const aiChecks = [
  [{ kind: 'giftIdeas', memberUid, budget: 'under $20' }, (result) => Array.isArray(result.ideas) && result.ideas.length === 5
    && result.ideas.every((idea) => isText(idea.title) && isText(idea.why) && isText(idea.priceRange) && !/peanut/i.test(`${idea.title} ${idea.why}`))
    && result.ideas.some((idea) => /Reading lamp|Synthetic Bookshop/.test(idea.title))],
  [{ kind: 'discussionQuestions', bookId: 'member-book', spoilerFree: true }, (result) => Array.isArray(result.questions)
    && result.questions.length === 8 && result.questions.every(isText) && result.questions.some((question) => question.includes('Synthetic member book'))],
  [{ kind: 'nextBooks' }, (result) => Array.isArray(result.picks) && result.picks.length === 5
    && result.picks.every((pick) => isText(pick.title) && isText(pick.author) && isText(pick.why))
    && result.picks.some((pick) => pick.why.includes('Synthetic member book'))],
  [{ kind: 'profileDraft', text: 'I am a retired teacher. I love gardening and quilting. I am allergic to peanuts.' }, (result) => isText(result.profile?.about)
    && ['favoriteAuthors', 'favoriteBooks', 'genres', 'hobbies', 'favoriteTreats', 'favoriteDrinks', 'favoriteStores', 'wishlist', 'giftAvoid']
      .every((field) => Array.isArray(result.profile[field]) && result.profile[field].every(isText))
    && result.profile.hobbies.includes('gardening') && result.profile.giftAvoid.includes('peanuts')],
  [{ kind: 'eventRecap', eventId: 'member-event', notes: 'Ten of us came.\nGreat chat about the ending.' }, (result) => isText(result.recap)
    && result.recap.includes('Synthetic member event') && result.recap.includes('Ten of us came.')],
]
for (const [index, [aiRequest, isValid]] of aiChecks.entries()) {
  const answer = await callFunction('aiAssist', { clubId: club.clubId, ...aiRequest }, memberToken)
  const body = answer.body.result
  if (!answer.response.ok || body?.kind !== aiRequest.kind || !isValid(body.result)
    || body.usage?.used !== index + 1 || body.usage.limit !== 300) {
    throw new Error(`aiAssist ${aiRequest.kind} returned an unexpected answer: ${JSON.stringify(answer.body)}`)
  }
}
if ((await usageRef.get()).data()?.aiCount !== aiChecks.length) throw new Error('AI usage was not counted once per successful request.')
const aiRejections = [
  [{ kind: 'discussionQuestions', bookId: 'no-such-book' }, memberToken, 'NOT_FOUND'],
  [{ kind: 'giftIdeas', memberUid: 'no-such-member' }, memberToken, 'NOT_FOUND'],
  [{ kind: 'profileDraft', text: 'x'.repeat(1501) }, memberToken, 'INVALID_ARGUMENT'],
  [{ kind: 'eventRecap', eventId: 'member-event', notes: 'x'.repeat(4001) }, memberToken, 'INVALID_ARGUMENT'],
  [{ kind: 'nextBooks', memberUid }, memberToken, 'INVALID_ARGUMENT'],
  [{ kind: 'horoscope' }, memberToken, 'INVALID_ARGUMENT'],
  [{ kind: 'nextBooks' }, outsiderToken, 'PERMISSION_DENIED'],
]
for (const [aiRequest, token, status] of aiRejections) {
  const rejected = await callFunction('aiAssist', { clubId: club.clubId, ...aiRequest }, token)
  if (rejected.response.ok || rejected.body.error?.status !== status) {
    throw new Error(`aiAssist should have answered ${status} for ${JSON.stringify(aiRequest).slice(0, 80)}: ${JSON.stringify(rejected.body)}`)
  }
}
if ((await usageRef.get()).data()?.aiCount !== aiChecks.length) throw new Error('A rejected AI request was counted against the club.')
const billingAfterAi = await callFunction('billingStatus', { clubId: club.clubId }, ownerToken)
if (billingAfterAi.body.result?.aiUsed !== aiChecks.length) {
  throw new Error(`billingStatus did not report AI usage: ${JSON.stringify(billingAfterAi.body)}`)
}
// Two requests race for the last one left this month: exactly one may succeed.
await usageRef.set({ aiCount: 299 }, { merge: true })
const lastRequests = await Promise.all([
  callFunction('aiAssist', { clubId: club.clubId, kind: 'nextBooks' }, memberToken),
  callFunction('aiAssist', { clubId: club.clubId, kind: 'nextBooks' }, ownerToken),
])
const overLimit = lastRequests.find((entry) => !entry.response.ok)
if (lastRequests.filter((entry) => entry.response.ok).length !== 1
  || overLimit?.body.error?.status !== 'RESOURCE_EXHAUSTED'
  || !/used all 300/i.test(overLimit.body.error.message ?? '')
  || (await usageRef.get()).data()?.aiCount !== 300) {
  throw new Error(`The monthly AI limit was not enforced exactly: ${JSON.stringify(lastRequests.map((entry) => entry.body))}`)
}

// Daily safety limits on AI cost: per person, then for the whole app. A refused request costs the club nothing.
const aiDay = new Date().toISOString().slice(0, 10)
const personLimitRef = adminDb.doc(`users/${memberUid}/rateLimits/ai`)
const everyoneLimitRef = adminDb.doc(`aiDailyUsage/${aiDay}`)
if (!((await personLimitRef.get()).data()?.count > 0) || !((await everyoneLimitRef.get()).data()?.count > 0)) {
  throw new Error('AI requests were not counted toward the daily safety limits.')
}
await usageRef.set({ aiCount: 5 }, { merge: true })
await personLimitRef.set({ day: aiDay, count: 25 })
const personOverLimit = await callFunction('aiAssist', { clubId: club.clubId, kind: 'nextBooks' }, memberToken)
await personLimitRef.set({ day: '2000-01-01', count: 25 })
const personNextDay = await callFunction('aiAssist', { clubId: club.clubId, kind: 'nextBooks' }, memberToken)
await everyoneLimitRef.set({ count: 250 })
const everyoneOverLimit = await callFunction('aiAssist', { clubId: club.clubId, kind: 'nextBooks' }, ownerToken)
if (personOverLimit.body.error?.status !== 'RESOURCE_EXHAUSTED' || !personNextDay.response.ok
  || everyoneOverLimit.body.error?.status !== 'RESOURCE_EXHAUSTED' || (await usageRef.get()).data()?.aiCount !== 6) {
  throw new Error(`The daily AI limits were not enforced: ${JSON.stringify([personOverLimit.body, personNextDay.body, everyoneOverLimit.body])}`)
}
await everyoneLimitRef.set({ count: 0 })

// ---- Club emails (written to emulatorOutbox here instead of being sent) ----
process.env.FUNCTIONS_EMULATOR = 'true'
process.env.GCLOUD_PROJECT = projectId
initializeAdminApp({ projectId }) // the functions' own code uses the default app
const { runEventReminders, runCommentDigest } = requireFunctions('./lib/reminders.js')
const HOUR = 60 * 60 * 1000
const [goingUid, optedOutUid] = exchangeMemberUids
const outbox = async () => (await adminDb.collection('emulatorOutbox').get()).docs.map((entry) => entry.data())
const sentTo = (emails) => emails.map((email) => email.uid).sort()
const expectSame = (actual, expected, what) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
}
const teaRef = adminDb.doc(`clubs/${club.clubId}/events/email-tea`)
const startsAt = Timestamp.fromMillis(Date.now() + 24 * HOUR)
await teaRef.set({ title: 'Tea & <b>books</b>', startsAt, timezone: 'America/New_York', venueName: 'Fellowship Hall', notes: '', status: 'scheduled', createdBy: ownerUid, createdAt: contributionTimestamp, updatedAt: contributionTimestamp })
await teaRef.collection('rsvps').doc(memberUid).set({ status: 'no', updatedAt: contributionTimestamp })
await teaRef.collection('rsvps').doc(goingUid).set({ status: 'going', bringing: 'Cookies', updatedAt: contributionTimestamp })
await adminDb.doc(`clubs/${club.clubId}/members/${optedOutUid}`).update({ emailReminders: false })

await Promise.all([runEventReminders(), runEventReminders()])
await runEventReminders()
let mail = await outbox()
expectSame(sentTo(mail), [ownerUid, goingUid].sort(), 'Reminders should skip people who said no or opted out, and never repeat')
const goingMail = mail.find((email) => email.uid === goingUid)
if (!/You said you’re going/.test(goingMail.text) || !/Cookies/.test(goingMail.text) || /<b>/.test(goingMail.html) || !goingMail.text.includes(`?club=${club.clubId}`)
  || !/haven’t replied/.test(mail.find((email) => email.uid === ownerUid).text) || !goingMail.headers['List-Unsubscribe-Post']) {
  throw new Error(`The reminder email was not written correctly: ${JSON.stringify(goingMail)}`)
}
await teaRef.update({ startsAt: Timestamp.fromMillis(startsAt.toMillis() + HOUR) })
await runEventReminders()
mail = await outbox()
expectSame(mail.length, 4, 'A gathering that moved should be reminded about again')

const memberNotice = await callFunction('notifyClub', { clubId: club.clubId, kind: 'eventCreated', id: 'email-tea' }, memberToken)
const ownerNotice = await callFunction('notifyClub', { clubId: club.clubId, kind: 'eventCreated', id: 'email-tea' }, ownerToken)
const mismatched = await callFunction('notifyClub', { clubId: club.clubId, kind: 'eventCancelled', id: 'email-tea' }, ownerToken)
await teaRef.update({ status: 'cancelled', updatedAt: Timestamp.now() })
const cancelled = await callFunction('notifyClub', { clubId: club.clubId, kind: 'eventCancelled', id: 'email-tea' }, ownerToken)
expectSame([memberNotice.body.error?.status, ownerNotice.body.result?.sent, mismatched.body.result?.sent, cancelled.body.result?.sent], ['PERMISSION_DENIED', 3, 0, 3], 'Club notices')
mail = await outbox()
const created = mail.filter((email) => email.key.startsWith('eventCreated'))
expectSame(sentTo(created), [memberUid, ...exchangeMemberUids].sort(), 'A notice should reach everyone but the person who sent it')
if (!created[0].subject.startsWith('New gathering: Tea') || !mail.some((email) => email.subject.startsWith('Cancelled: Tea'))) throw new Error('Notice subjects are wrong.')
await adminDb.doc(`clubs/${club.clubId}/private/emailNotices`).set({ day: new Date().toISOString().slice(0, 10), count: 12 })
const tooMany = await callFunction('notifyClub', { clubId: club.clubId, kind: 'eventCancelled', id: 'email-tea' }, ownerToken)
expectSame(tooMany.body.error?.status, 'RESOURCE_EXHAUSTED', 'Notices per day')

// Daily comment round-up: other people's comments only, spoilers hidden, once a day.
const commentsRef = adminDb.collection(`clubs/${club.clubId}/comments`)
const commentBase = { target: 'books/member-book', createdAt: Timestamp.now() }
await commentsRef.doc('by-member').set({ ...commentBase, uid: memberUid, text: 'A lovely slow start' })
await commentsRef.doc('by-going').set({ ...commentBase, uid: goingUid, text: 'The gardener did it', spoiler: true })
await commentsRef.doc('old').set({ ...commentBase, uid: memberUid, text: 'Ancient history', createdAt: Timestamp.fromMillis(Date.now() - 30 * HOUR) })
await runCommentDigest()
await runCommentDigest()
const digest = (await outbox()).filter((email) => email.key.startsWith('digest-'))
expectSame(sentTo(digest), [ownerUid, memberUid, ...exchangeMemberUids].sort(), 'Comment round-up')
const memberDigest = digest.find((email) => email.uid === memberUid)
const ownerDigest = digest.find((email) => email.uid === ownerUid)
if (/lovely slow start/.test(memberDigest.text) || !/lovely slow start/.test(ownerDigest.text) || /gardener|Ancient/.test(ownerDigest.text) || !/spoilers/.test(ownerDigest.text)) {
  throw new Error(`The comment round-up showed the wrong things: ${ownerDigest.text}`)
}

// Birthday a week ahead: members and people without an account, never the birthday person, once a year.
const weekAhead = new Date(Date.now() + 7 * 24 * HOUR)
const birthday = { birthdayMonth: weekAhead.getUTCMonth() + 1, birthdayDay: weekAhead.getUTCDate() }
const ruthRef = adminDb.doc(`clubs/${club.clubId}/people/ruth`)
await ruthRef.set({ displayName: 'Ruth Without', ...birthday, favoriteTreats: ['Fudge'], wishlist: ['Bird feeder'], about: 'Gardener', addedBy: ownerUid, createdAt: contributionTimestamp, updatedAt: contributionTimestamp })
await adminDb.doc(`clubs/${club.clubId}/members/${goingUid}`).update({ ...birthday, displayName: 'Gwen Going' })
await adminDb.doc(`clubs/${club.clubId}/members/${optedOutUid}`).update({ emailBirthdays: false })
const { runBirthdayHeadsUp } = requireFunctions('./lib/reminders.js')
await runBirthdayHeadsUp()
await runBirthdayHeadsUp()
const birthdayMail = (await outbox()).filter((email) => email.key.startsWith('birthday-'))
expectSame(sentTo(birthdayMail.filter((email) => /Ruth/.test(email.subject))), [goingUid, memberUid, ownerUid].sort(), 'Heads-up about someone without an account')
expectSame(sentTo(birthdayMail.filter((email) => /Gwen/.test(email.subject))), [memberUid, ownerUid].sort(), 'Heads-up about a member, but not to them')
if (!birthdayMail.some((email) => /Fudge/.test(email.text) && /Bird feeder/.test(email.text))) throw new Error('The birthday email left out the gift ideas.')

// ---- Couples are kept apart, and impossible rules are explained ----
const coupleRef = adminDb.doc(`clubs/${club.clubId}/exchanges/couples`)
const everyone = [ownerUid, memberUid, goingUid, optedOutUid]
await coupleRef.set({ name: 'Couples', budget: '', exchangeDate: '', notes: '', status: 'signup', createdBy: ownerUid, createdAt: contributionTimestamp, updatedAt: contributionTimestamp })
await Promise.all(everyone.map((uid) => coupleRef.collection('participants').doc(uid).set(participantRecord)))
await coupleRef.collection('settings').doc('exclusions').set({ pairs: [memberUid, goingUid, optedOutUid].map((uid) => ({ a: ownerUid, b: uid })), updatedAt: contributionTimestamp })
const impossible = await callFunction('drawExchange', { clubId: club.clubId, exchangeId: 'couples' }, ownerToken)
if (impossible.body.error?.status !== 'FAILED_PRECONDITION' || !/kept apart/.test(impossible.body.error.message)) throw new Error(`Impossible rules were not explained: ${JSON.stringify(impossible.body)}`)
for (let round = 0; round < 6; round += 1) {
  await coupleRef.update({ status: 'signup' })
  await coupleRef.collection('settings').doc('exclusions').set({ pairs: [{ a: ownerUid, b: memberUid }], updatedAt: contributionTimestamp })
  const drawnCouples = await callFunction('drawExchange', { clubId: club.clubId, exchangeId: 'couples' }, ownerToken)
  const matched = new Map((await coupleRef.collection('assignments').get()).docs.map((entry) => [entry.id, entry.data().recipientUid]))
  if (!drawnCouples.response.ok || matched.get(ownerUid) === memberUid || matched.get(memberUid) === ownerUid || new Set(matched.values()).size !== 4) {
    throw new Error(`Couples were matched with each other: ${JSON.stringify([...matched])}`)
  }
}

// ---- Gift plans and pages for people without an account ----
const plansFor = (id) => adminDb.collection(`clubs/${club.clubId}/gifting/${id}/notes`)
const planRecord = (uid, text) => ({ uid, text, getting: true, createdAt: contributionTimestamp })
await Promise.all([
  plansFor('ruth').doc('feeder').set(planRecord(memberUid, 'Bird feeder')),
  plansFor(ownerUid).doc('by-member').set(planRecord(memberUid, 'For the owner')),
  plansFor(ownerUid).doc('by-going').set(planRecord(goingUid, 'Also for the owner')),
  plansFor(memberUid).doc('by-owner').set(planRecord(ownerUid, 'For the member')),
])
const ruthInvite = await callFunction('createClubInvitation', { clubId: club.clubId, personId: 'ruth' }, ownerToken)
const ruthToken = await createSyntheticAccount('emulator-ruth@example.test')
const ruthUid = uidFromIdToken(ruthToken)
const ruthJoined = await callFunction('redeemClubInvitation', { token: ruthInvite.body.result?.token }, ruthToken)
const ruthProfile = (await adminDb.doc(`clubs/${club.clubId}/members/${ruthUid}`).get()).data()
expectSame([ruthJoined.response.ok, ruthProfile?.role, ruthProfile?.wishlist, ruthProfile?.about, ruthProfile?.birthdayMonth, (await ruthRef.get()).exists, (await plansFor(ruthUid).get()).docs.map((note) => note.data().text), (await plansFor('ruth').get()).size],
  [true, 'member', ['Bird feeder'], 'Gardener', birthday.birthdayMonth, false, ['Bird feeder'], 0], 'Joining with a personal invitation takes over the page')

const noraRef = adminDb.doc(`clubs/${club.clubId}/people/nora`)
await noraRef.set({ displayName: 'Nora', about: 'From the page', hobbies: ['Chess'], addedBy: ownerUid, createdAt: contributionTimestamp, updatedAt: contributionTimestamp })
await Promise.all([plansFor('nora').doc('a').set(planRecord(memberUid, 'Chess set')), plansFor('nora').doc('b').set(planRecord(ruthUid, 'Written by herself'))])
const mergeByMember = await callFunction('mergePerson', { clubId: club.clubId, personId: 'nora', memberUid: ruthUid }, memberToken)
const mergeByOwner = await callFunction('mergePerson', { clubId: club.clubId, personId: 'nora', memberUid: ruthUid }, ownerToken)
const merged = (await adminDb.doc(`clubs/${club.clubId}/members/${ruthUid}`).get()).data()
expectSame([mergeByMember.body.error?.status, mergeByOwner.response.ok, merged.about, merged.hobbies, (await noraRef.get()).exists, (await plansFor(ruthUid).get()).docs.map((note) => note.data().text).sort()],
  ['PERMISSION_DENIED', true, 'Gardener', ['Chess'], false, ['Bird feeder', 'Chess set']], 'Combining a page with a member fills only the gaps')
const ideasSeenBy = async (token) => {
  const answer = await callFunction('aiAssist', { clubId: club.clubId, kind: 'giftIdeas', memberUid: ruthUid }, token)
  if (!answer.response.ok) throw new Error(`Gift ideas failed: ${JSON.stringify(answer.body)}`)
  return answer.body.result.result.ideas.some((idea) => idea.title === 'Bird feeder')
}
expectSame([await ideasSeenBy(ownerToken), await ideasSeenBy(ruthToken)], [false, true], 'Gift ideas should skip what is already planned, without giving it away to the person')
await callFunction('leaveClub', { clubId: club.clubId }, ruthToken)

// "Stop emails": opening the link only asks, a bad link does nothing, the button works.
const stopUrl = goingMail.headers['List-Unsubscribe'].slice(1, -1)
const goingRef = adminDb.doc(`clubs/${club.clubId}/members/${goingUid}`)
const opened = await fetch(stopUrl)
const afterOpening = (await goingRef.get()).data()
const forged = await fetch(stopUrl.replace(/t=[^&]+/, `t=${'x'.repeat(32)}`), { method: 'POST' })
const afterForged = (await goingRef.get()).data()
const stopped = await fetch(stopUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' })
const afterStopping = (await goingRef.get()).data()
expectSame([opened.status, afterOpening.emailUpdates ?? 'unset', forged.status, afterForged.emailUpdates ?? 'unset', stopped.status, afterStopping.emailUpdates, afterStopping.emailReminders], [200, 'unset', 400, 'unset', 200, false, false], 'Unsubscribing')

const datePollRef = adminDb.doc(`clubs/${club.clubId}/datePolls/synthetic-dates`)
await datePollRef.set({ title: 'Synthetic dates', options: [startsAt, startsAt], timezone: 'UTC', status: 'open', createdBy: memberUid, createdAt: contributionTimestamp, updatedAt: contributionTimestamp })
await datePollRef.collection('answers').doc(memberUid).set({ picks: [0], updatedAt: contributionTimestamp })

// ---- Things the departing member wrote about themself ----
const pollRef = adminDb.doc(`clubs/${club.clubId}/polls/synthetic-poll`)
await Promise.all([
  pollRef.set({
    title: 'Synthetic poll',
    bookIds: ['member-book', 'other-book'],
    status: 'open',
    createdBy: memberUid,
    createdAt: contributionTimestamp,
    updatedAt: contributionTimestamp,
  }),
  pollRef.collection('votes').doc(memberUid).set({ bookId: 'member-book', updatedAt: contributionTimestamp }),
  pollRef.collection('votes').doc(ownerUid).set({ bookId: 'other-book', updatedAt: contributionTimestamp }),
  adminDb.doc(`clubs/${club.clubId}/events/member-event/rsvps/${memberUid}`).set({ status: 'going', updatedAt: contributionTimestamp }),
  adminDb.doc(`clubs/${club.clubId}/events/member-event/rsvps/${ownerUid}`).set({ status: 'maybe', updatedAt: contributionTimestamp }),
  adminDb.doc(`clubs/${club.clubId}/reviews/member-book_${ownerUid}`).set({
    bookId: 'member-book',
    uid: ownerUid,
    rating: 4,
    updatedAt: contributionTimestamp,
  }),
  adminDb.doc(`clubs/${club.clubId}/exchanges/member-made-exchange`).set({ ...drawnExchange, status: 'signup', createdBy: memberUid }),
])

const oldClubLink = await callFunction('createClubInvitation', { clubId: club.clubId, maxUses: 5 }, ownerToken)
const matchesBefore = new Map((await exchangeRef.collection('assignments').get()).docs.map((entry) => [entry.id, entry.data().recipientUid]))
const removal = await callFunction('removeClubMember', { clubId: club.clubId, memberUid }, ownerToken)
if (!removal.response.ok || removal.body.result?.removed !== true) {
  throw new Error(`Club member removal failed: ${JSON.stringify(removal)}`)
}
const removedProfile = await adminDb.doc(`clubs/${club.clubId}/members/${memberUid}`).get()
const anonymizedBook = await adminDb.doc(`clubs/${club.clubId}/books/member-book`).get()
const anonymizedEvent = await adminDb.doc(`clubs/${club.clubId}/events/member-event`).get()
const anonymizedRead = await adminDb.doc(`clubs/${club.clubId}/readingHistory/member-read`).get()
const anonymizedRecommendation = await adminDb.doc(`clubs/${club.clubId}/recommendations/member-recommendation`).get()
if (removedProfile.exists
  || anonymizedBook.data()?.createdBy !== 'former-member'
  || anonymizedEvent.data()?.createdBy !== 'former-member'
  || anonymizedEvent.data()?.hostUid !== 'former-member'
  || anonymizedRead.data()?.addedBy !== 'former-member'
  || anonymizedRecommendation.data()?.recommendedBy !== 'former-member') {
  throw new Error('Member removal did not remove the profile and anonymize retained club contributions.')
}

const leftoverPaths = [
  `clubs/${club.clubId}/gifting/${ownerUid}/notes/by-member`,
  `clubs/${club.clubId}/gifting/${memberUid}/notes/by-owner`,
  `clubs/${club.clubId}/comments/by-member`,
  `clubs/${club.clubId}/datePolls/synthetic-dates/answers/${memberUid}`,
  `clubs/${club.clubId}/events/member-event/rsvps/${memberUid}`,
  `clubs/${club.clubId}/reviews/member-book_${memberUid}`,
  `clubs/${club.clubId}/polls/synthetic-poll/votes/${memberUid}`,
  `clubs/${club.clubId}/exchanges/synthetic-exchange/participants/${memberUid}`,
  `clubs/${club.clubId}/exchanges/synthetic-exchange/assignments/${memberUid}`,
]
const leftovers = await Promise.all(leftoverPaths.map((path) => adminDb.doc(path).get()))
if (leftovers.some((entry) => entry.exists)) {
  throw new Error(`Member removal left personal records behind: ${leftoverPaths.filter((_, index) => leftovers[index].exists).join(', ')}`)
}
const keptPaths = [
  `clubs/${club.clubId}/gifting/${ownerUid}/notes/by-going`,
  `clubs/${club.clubId}/comments/by-going`,
  `clubs/${club.clubId}/events/member-event/rsvps/${ownerUid}`,
  `clubs/${club.clubId}/reviews/member-book_${ownerUid}`,
  `clubs/${club.clubId}/polls/synthetic-poll/votes/${ownerUid}`,
  `clubs/${club.clubId}/exchanges/synthetic-exchange/participants/${ownerUid}`,
]
if ((await Promise.all(keptPaths.map((path) => adminDb.doc(path).get()))).some((entry) => !entry.exists)) {
  throw new Error('Member removal deleted records that belong to other members.')
}
const assignmentsAfterRemoval = await exchangeRef.collection('assignments').get()
const remainingGivers = giverUids.filter((uid) => uid !== memberUid).sort()
const giverOfLeaver = [...matchesBefore].find(([, recipientUid]) => recipientUid === memberUid)[0]
if (JSON.stringify(assignmentsAfterRemoval.docs.map((entry) => entry.id).sort()) !== JSON.stringify(remainingGivers)
  || JSON.stringify(assignmentsAfterRemoval.docs.map((entry) => entry.data().recipientUid).sort()) !== JSON.stringify(remainingGivers)
  || assignmentsAfterRemoval.docs.some((entry) => entry.id === entry.data().recipientUid)
  || !assignmentsAfterRemoval.docs.find((entry) => entry.id === giverOfLeaver)?.data().reassignedAt) {
  throw new Error('After someone leaves a drawn exchange, everyone left must still give once and receive once.')
}
if ((await pollRef.get()).data()?.createdBy !== 'former-member'
  || (await adminDb.doc(`clubs/${club.clubId}/exchanges/member-made-exchange`).get()).data()?.createdBy !== 'former-member') {
  throw new Error('Member removal did not anonymize the polls and gift exchanges they created.')
}

// A removed member cannot return with a link made before the removal, but a newer invitation works.
const sneakBack = await callFunction('redeemClubInvitation', { token: oldClubLink.body.result.token }, memberToken)
if (sneakBack.response.ok || sneakBack.body.error?.status !== 'FAILED_PRECONDITION') {
  throw new Error(`A removed member got back in with an old link: ${JSON.stringify(sneakBack.body)}`)
}
const freshInvite = await callFunction('createClubInvitation', { clubId: club.clubId }, ownerToken)
const welcomedBack = await callFunction('redeemClubInvitation', { token: freshInvite.body.result.token }, memberToken)
if (!welcomedBack.response.ok) throw new Error(`A new invitation did not let a removed member return: ${JSON.stringify(welcomedBack.body)}`)
const leftAgain = await callFunction('leaveClub', { clubId: club.clubId }, memberToken)
const returnedAfterLeaving = await callFunction('redeemClubInvitation', { token: oldClubLink.body.result.token }, memberToken)
if (!leftAgain.response.ok || !returnedAfterLeaving.response.ok) {
  throw new Error('Someone who left by choice should be able to come back with a working link.')
}
await callFunction('leaveClub', { clubId: club.clubId }, memberToken)

const concurrentInvite = await callFunction('createClubInvitation', { clubId: club.clubId }, ownerToken)
const concurrentToken = concurrentInvite.body.result?.token
if (!concurrentInvite.response.ok || typeof concurrentToken !== 'string') {
  throw new Error(`Concurrent-redemption invitation setup failed: ${JSON.stringify(concurrentInvite)}`)
}
const concurrentMemberA = await createSyntheticAccount('emulator-concurrent-a@example.test')
const concurrentMemberB = await createSyntheticAccount('emulator-concurrent-b@example.test')
const concurrentResults = await Promise.all([
  callFunction('redeemClubInvitation', { token: concurrentToken }, concurrentMemberA),
  callFunction('redeemClubInvitation', { token: concurrentToken }, concurrentMemberB),
])
if (concurrentResults.filter((result) => result.response.ok).length !== 1) {
  throw new Error(`Single-use invitation did not allow exactly one concurrent redemption: ${JSON.stringify(concurrentResults.map((result) => result.body))}`)
}

const revocableInvite = await callFunction('createClubInvitation', { clubId: club.clubId }, ownerToken)
const revocableData = revocableInvite.body.result
if (!revocableInvite.response.ok || typeof revocableData?.token !== 'string') {
  throw new Error(`Second invitation creation failed: ${JSON.stringify(revocableInvite)}`)
}
const revokeResponse = await callFunction('revokeClubInvitation', {
  clubId: club.clubId,
  invitationId: revocableData.invitationId,
}, ownerToken)
if (!revokeResponse.response.ok || revokeResponse.body.result?.revoked !== true) {
  throw new Error(`Invitation revocation failed: ${JSON.stringify(revokeResponse)}`)
}
const revokedMemberToken = await createSyntheticAccount('emulator-revoked-member@example.test')
const revokedRedemption = await callFunction('redeemClubInvitation', { token: revocableData.token }, revokedMemberToken)
if (revokedRedemption.response.ok) {
  throw new Error('A revoked invitation unexpectedly redeemed.')
}

const winningConcurrentToken = concurrentResults[0].response.ok ? concurrentMemberA : concurrentMemberB
const newOwnerUid = uidFromIdToken(winningConcurrentToken)
const transfer = await callFunction('transferClubOwnership', { clubId: club.clubId, newOwnerUid }, ownerToken)
if (!transfer.response.ok || transfer.body.result?.transferred !== true) {
  throw new Error(`Club owner transfer failed: ${JSON.stringify(transfer)}`)
}

const archive = await callFunction('leaveClub', { clubId: secondClub.body.result.clubId }, ownerToken)
if (!archive.response.ok || archive.body.result?.archived !== true) {
  throw new Error(`Last-owner archive failed: ${JSON.stringify(archive)}`)
}
const wrongDeleteConfirmation = await callFunction('deleteArchivedClub', {
  clubId: secondClub.body.result.clubId,
  confirmationName: 'Wrong name',
}, ownerToken)
if (wrongDeleteConfirmation.response.ok) throw new Error('Archived club deletion accepted the wrong confirmation name.')
const deleteArchive = await callFunction('deleteArchivedClub', {
  clubId: secondClub.body.result.clubId,
  confirmationName: 'Synthetic Second Club',
}, ownerToken)
if (!deleteArchive.response.ok || deleteArchive.body.result?.deleted !== true) {
  throw new Error(`Explicit archived-club deletion failed: ${JSON.stringify(deleteArchive)}`)
}

const finalOwnerClub = await callFunction('createClub', { name: 'Synthetic Account Deletion Club', timezone: 'UTC' }, ownerToken)
if (!finalOwnerClub.response.ok) throw new Error(`Final lifecycle test club creation failed: ${JSON.stringify(finalOwnerClub)}`)
const soloClubId = finalOwnerClub.body.result.clubId
const putAwayClub = await callFunction('createClub', { name: 'Synthetic Put-away Club', timezone: 'UTC' }, ownerToken)
const putAwayClubId = putAwayClub.body.result.clubId
await callFunction('leaveClub', { clubId: putAwayClubId }, ownerToken)
// Without confirmation the account is left completely alone and the clubs are listed.
for (const eraseClubIds of [undefined, [soloClubId]]) {
  const unconfirmed = await callFunction('deleteAccount', eraseClubIds ? { eraseClubIds } : {}, ownerToken)
  const listed = (unconfirmed.body.error?.details?.clubs ?? []).map((entry) => entry.clubId).sort()
  if (unconfirmed.response.ok || JSON.stringify(listed) !== JSON.stringify([soloClubId, putAwayClubId].sort())
    || (await adminDb.doc(`clubs/${soloClubId}`).get()).data()?.status !== 'active'
    || !(await adminDb.doc(`clubs/${soloClubId}/members/${uidFromIdToken(ownerToken)}`).get()).exists) {
    throw new Error(`Account deletion changed something before the clubs were confirmed: ${JSON.stringify(unconfirmed.body)}`)
  }
}

const accountDelete = await callFunction('deleteAccount', { eraseClubIds: [soloClubId, putAwayClubId, club.clubId] }, ownerToken)
if (!accountDelete.response.ok || accountDelete.body.result?.deleted !== true) {
  throw new Error(`Confirmed account deletion failed: ${JSON.stringify(accountDelete)}`)
}
if ((await adminDb.doc(`clubs/${soloClubId}`).get()).exists || (await adminDb.doc(`clubs/${putAwayClubId}`).get()).exists) {
  throw new Error('Clubs confirmed for erasing were left behind.')
}
if (!(await adminDb.doc(`clubs/${club.clubId}`).get()).exists) {
  throw new Error('Account deletion erased a club that still has other members.')
}
if ((await adminDb.doc(`users/${uidFromIdToken(ownerToken)}`).get()).exists) {
  throw new Error('Account profile data remains after account deletion.')
}
await adminApp.delete()

console.log('Emulator smoke checks passed: multi-club Auth, invite lifecycle/concurrency, club details and member roles, billing status, gift-exchange draws, AI helper demo answers and usage limits, reminders, notices, comment round-ups, birthday heads-ups and unsubscribing, couples kept apart, gift plans and people without an account, member removal/anonymization/cleanup, owner-transfer/archive safeguards, explicit archived-club deletion, and account-wide deletion.')
