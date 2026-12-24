import { randomInt } from 'node:crypto'
import { Timestamp } from 'firebase-admin/firestore'
import type { DocumentReference } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { allowedBy, drawAssignments, pairsFromData } from './matching'
import { db, onlyKeys, payloadRecord, requireUid, requiredId } from './shared'

const MIN_PARTICIPANTS = 3
const MAX_PARTICIPANTS = 200

/** Who each person had in the club's most recent earlier draw, so the same match isn't repeated. */
async function previousMatches(clubRef: DocumentReference, exchangeId: string): Promise<Map<string, string>> {
  const drawn = await clubRef.collection('exchanges').where('status', '==', 'drawn').get()
  const latest = drawn.docs.filter((entry) => entry.id !== exchangeId && entry.data().drawnAt instanceof Timestamp)
    .sort((left, right) => right.data().drawnAt.toMillis() - left.data().drawnAt.toMillis())[0]
  if (!latest) return new Map()
  const assignments = await latest.ref.collection('assignments').get()
  return new Map(assignments.docs.map((entry) => [entry.id, String(entry.data().recipientUid)]))
}

export const drawExchange = onCall(async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['clubId', 'exchangeId'])
  const clubId = requiredId(data.clubId, 'Club ID')
  const exchangeId = requiredId(data.exchangeId, 'Gift exchange')
  const clubRef = db.doc(`clubs/${clubId}`)
  const exchangeRef = clubRef.collection('exchanges').doc(exchangeId)
  let participantCount = 0
  const previous = await previousMatches(clubRef, exchangeId)

  await db.runTransaction(async (transaction) => {
    const [clubSnapshot, actorSnapshot, exchangeSnapshot, participants, activeMembers, exclusions] = await Promise.all([
      transaction.get(clubRef),
      transaction.get(clubRef.collection('members').doc(uid)),
      transaction.get(exchangeRef),
      transaction.get(exchangeRef.collection('participants')),
      transaction.get(clubRef.collection('members').where('status', '==', 'active').select()),
      transaction.get(exchangeRef.collection('settings').doc('exclusions')),
    ])
    const actor = actorSnapshot.data()
    if (!actor || actor.status !== 'active' || !['owner', 'admin'].includes(actor.role)) {
      throw new HttpsError('permission-denied', 'Only the club owner or an admin can draw names.')
    }
    const club = clubSnapshot.data()
    if (!club || club.status !== 'active') throw new HttpsError('not-found', 'This club is no longer available.')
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

    // Keeping couples apart is a rule. Not repeating the last draw is only a wish, dropped when it can't be met.
    const allowed = allowedBy(pairsFromData(exclusions.data()?.pairs))
    const matches = drawAssignments(givers, (giver, recipient) => allowed(giver, recipient) && previous.get(giver) !== recipient, randomInt)
      ?? drawAssignments(givers, allowed, randomInt)
    if (!matches) {
      throw new HttpsError('failed-precondition', 'With those people kept apart, there is no way to match everyone. Remove one of the pairs, or wait for more people to join.')
    }

    const now = Timestamp.now()
    for (const entry of participants.docs) {
      if (!activeUids.has(entry.id)) transaction.delete(entry.ref)
    }
    for (const [giverUid, recipientUid] of matches) {
      transaction.set(exchangeRef.collection('assignments').doc(giverUid), { recipientUid, createdAt: now })
    }
    transaction.update(exchangeRef, { status: 'drawn', drawnAt: now, updatedAt: now })
    participantCount = givers.length
  })

  return { drawn: true, participantCount }
})
