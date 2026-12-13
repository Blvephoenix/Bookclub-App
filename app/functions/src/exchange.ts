import { randomInt } from 'node:crypto'
import { Timestamp } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { STRIPE_SECRET_KEY, effectivePlan } from './plan'
import { db, onlyKeys, payloadRecord, requireUid, requiredId } from './shared'

const MIN_PARTICIPANTS = 3
const MAX_PARTICIPANTS = 200

function shuffled<Item>(items: Item[]): Item[] {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = randomInt(index + 1)
    ;[result[index], result[swap]] = [result[swap], result[index]]
  }
  return result
}

/**
 * Pairs every giver with a recipient so that nobody draws themself and
 * everyone receives exactly once. Reshuffles until no one is matched with
 * themself, which makes every valid draw equally likely.
 */
export function drawAssignments(participants: string[]): Map<string, string> {
  if (participants.length < 2) throw new Error('At least two participants are required.')
  for (;;) {
    const recipients = shuffled(participants)
    if (participants.every((giver, index) => recipients[index] !== giver)) {
      return new Map(participants.map((giver, index) => [giver, recipients[index]]))
    }
  }
}

export const drawExchange = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['clubId', 'exchangeId'])
  const clubId = requiredId(data.clubId, 'Club ID')
  const exchangeId = requiredId(data.exchangeId, 'Gift exchange')
  const clubRef = db.doc(`clubs/${clubId}`)
  const exchangeRef = clubRef.collection('exchanges').doc(exchangeId)
  let participantCount = 0

  await db.runTransaction(async (transaction) => {
    const [clubSnapshot, actorSnapshot, exchangeSnapshot, participants, activeMembers] = await Promise.all([
      transaction.get(clubRef),
      transaction.get(clubRef.collection('members').doc(uid)),
      transaction.get(exchangeRef),
      transaction.get(exchangeRef.collection('participants')),
      transaction.get(clubRef.collection('members').where('status', '==', 'active').select()),
    ])
    const actor = actorSnapshot.data()
    if (!actor || actor.status !== 'active' || !['owner', 'admin'].includes(actor.role)) {
      throw new HttpsError('permission-denied', 'Only the club owner or an admin can draw names.')
    }
    const club = clubSnapshot.data()
    if (!club || club.status !== 'active') throw new HttpsError('not-found', 'This club is no longer available.')
    if (effectivePlan(club) !== 'pro') {
      throw new HttpsError('failed-precondition', 'Drawing names is part of LitSync Pro. The club owner can upgrade in Settings.')
    }
    const exchange = exchangeSnapshot.data()
    if (!exchange) throw new HttpsError('not-found', 'This gift exchange could not be found.')
    if (exchange.status !== 'signup') {
      throw new HttpsError('failed-precondition', 'Names have already been drawn for this gift exchange.')
    }

    // Only people who are still active members take part; stale sign-ups are tidied away.
    const activeUids = new Set(activeMembers.docs.map((member) => member.id))
    const givers = participants.docs.filter((entry) => activeUids.has(entry.id)).map((entry) => entry.id)
    if (givers.length < MIN_PARTICIPANTS) {
      throw new HttpsError('failed-precondition', `At least ${MIN_PARTICIPANTS} people need to join before names can be drawn.`)
    }
    if (givers.length > MAX_PARTICIPANTS) {
      throw new HttpsError('failed-precondition', `A gift exchange can include up to ${MAX_PARTICIPANTS} people.`)
    }

    const now = Timestamp.now()
    for (const entry of participants.docs) {
      if (!activeUids.has(entry.id)) transaction.delete(entry.ref)
    }
    for (const [giverUid, recipientUid] of drawAssignments(givers)) {
      transaction.set(exchangeRef.collection('assignments').doc(giverUid), { recipientUid, createdAt: now })
    }
    transaction.update(exchangeRef, { status: 'drawn', drawnAt: now, updatedAt: now })
    participantCount = givers.length
  })

  return { drawn: true, participantCount }
})
