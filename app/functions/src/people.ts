import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import type { DocumentData } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { batchWrite, db, onlyKeys, payloadRecord, requireUid, requiredId } from './shared'

/**
 * clubs/{clubId}/people/{personId}: a page an organizer keeps for someone who
 * has no account, so the club still knows their birthday and what they like.
 */
const LIST_FIELDS = [
  'favoriteAuthors', 'favoriteBooks', 'genres', 'hobbies', 'favoriteTreats', 'favoriteDrinks', 'favoriteStores', 'wishlist', 'giftAvoid',
] as const
const TEXT_FIELDS = ['about', 'sharedLocationLabel'] as const

/** The details on a person's page that `member` hasn't filled in themself. */
export function detailsToCarryOver(person: DocumentData, member: DocumentData): Record<string, unknown> {
  const details: Record<string, unknown> = {}
  for (const field of LIST_FIELDS) {
    if (Array.isArray(person[field]) && person[field].length > 0 && !(Array.isArray(member[field]) && member[field].length > 0)) details[field] = person[field]
  }
  for (const field of TEXT_FIELDS) if (person[field] && !member[field]) details[field] = person[field]
  if (person.birthdayMonth && person.birthdayDay && !member.birthdayMonth) {
    details.birthdayMonth = person.birthdayMonth
    details.birthdayDay = person.birthdayDay
  }
  return details
}

export function giftNotes(clubId: string, recipientId: string) {
  return db.collection(`clubs/${clubId}/gifting/${recipientId}/notes`)
}

/** Moves the club's gift plans to the person's real profile, minus any they wrote about themself. */
export async function moveGiftNotes(clubId: string, personId: string, memberUid: string) {
  const notes = await giftNotes(clubId, personId).get()
  const contents = new Map(notes.docs.map((note) => [note.ref.path, note]))
  await batchWrite(notes.docs.map((note) => note.ref), (batch, ref) => {
    const note = contents.get(ref.path)!
    if (note.data().uid !== memberUid) batch.set(giftNotes(clubId, memberUid).doc(note.id), note.data())
    batch.delete(ref)
  }, 2)
}

/** For someone who joined with the club's ordinary link although an organizer had already made a page for them. */
export const mergePerson = onCall(async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['clubId', 'personId', 'memberUid'])
  const clubId = requiredId(data.clubId, 'Club ID')
  const personId = requiredId(data.personId, 'Person')
  const memberUid = requiredId(data.memberUid, 'Member')
  const clubRef = db.doc(`clubs/${clubId}`)
  const personRef = clubRef.collection('people').doc(personId)
  const memberRef = clubRef.collection('members').doc(memberUid)
  await db.runTransaction(async (transaction) => {
    const [actorSnapshot, personSnapshot, memberSnapshot] = await Promise.all([
      transaction.get(clubRef.collection('members').doc(uid)), transaction.get(personRef), transaction.get(memberRef),
    ])
    const actor = actorSnapshot.data()
    if (!actor || actor.status !== 'active' || !['owner', 'admin'].includes(actor.role)) {
      throw new HttpsError('permission-denied', 'Only the club’s organizers can do that.')
    }
    if (!personSnapshot.exists) throw new HttpsError('not-found', 'That page could not be found. It may already have been combined.')
    const member = memberSnapshot.data()
    if (!member || member.status !== 'active') throw new HttpsError('not-found', 'That person is no longer a member of this club.')
    transaction.update(memberRef, { ...detailsToCarryOver(personSnapshot.data()!, member), profileUpdatedAt: Timestamp.now() })
    transaction.delete(personRef)
    transaction.update(clubRef, { updatedAt: FieldValue.serverTimestamp() })
  })
  await moveGiftNotes(clubId, personId, memberUid)
  return { merged: true }
})
