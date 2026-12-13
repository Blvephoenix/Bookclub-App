import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { db, onlyKeys, optionalText, payloadRecord, requireUid, requiredId, requiredText } from './shared'

export const updateClub = onCall(async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['clubId', 'name', 'description', 'currentBookId'])
  const clubId = requiredId(data.clubId, 'Club ID')
  const name = data.name === undefined ? undefined : requiredText(data.name, 'Club name', 2, 80)
  const description = data.description === undefined ? undefined : optionalText(data.description, 'Description', 300)
  const currentBookId = data.currentBookId === undefined || data.currentBookId === null
    ? data.currentBookId
    : requiredId(data.currentBookId, 'Book')
  if (name === undefined && description === undefined && currentBookId === undefined) {
    throw new HttpsError('invalid-argument', 'Choose something to change first.')
  }

  const clubRef = db.doc(`clubs/${clubId}`)
  await db.runTransaction(async (transaction) => {
    const [clubSnapshot, actorSnapshot] = await Promise.all([
      transaction.get(clubRef),
      transaction.get(clubRef.collection('members').doc(uid)),
    ])
    const actor = actorSnapshot.data()
    if (!actor || actor.status !== 'active' || !['owner', 'admin'].includes(actor.role)) {
      throw new HttpsError('permission-denied', 'Only the club owner or an admin can change club details.')
    }
    const club = clubSnapshot.data()
    if (!club || club.status !== 'active') throw new HttpsError('not-found', 'This club is no longer available.')

    const changes: Record<string, unknown> = { updatedAt: Timestamp.now() }
    if (description !== undefined) changes.description = description
    if (typeof currentBookId === 'string') {
      const bookSnapshot = await transaction.get(clubRef.collection('books').doc(currentBookId))
      if (!bookSnapshot.exists) {
        throw new HttpsError('not-found', 'That book is no longer in your club library. Pick another one.')
      }
      changes.currentBookId = currentBookId
    } else if (currentBookId === null) {
      changes.currentBookId = FieldValue.delete()
    }
    if (name !== undefined && name !== club.name) {
      const activeMembers = await transaction.get(clubRef.collection('members').where('status', '==', 'active'))
      if (activeMembers.size > 450) {
        throw new HttpsError('failed-precondition', 'This club is too large to rename here. Please contact support.')
      }
      changes.name = name
      for (const member of activeMembers.docs) {
        transaction.set(
          db.doc(`users/${member.id}/clubMemberships/${clubId}`),
          { clubNameForSwitcher: name },
          { merge: true },
        )
      }
    }
    transaction.update(clubRef, changes)
  })

  return { updated: true }
})

export const setMemberRole = onCall(async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['clubId', 'memberUid', 'role'])
  const clubId = requiredId(data.clubId, 'Club ID')
  const memberUid = requiredId(data.memberUid, 'Member ID')
  const role = data.role
  if (role !== 'admin' && role !== 'member') {
    throw new HttpsError('invalid-argument', 'Choose either admin or member.')
  }
  if (memberUid === uid) throw new HttpsError('invalid-argument', 'You cannot change your own role.')

  const clubRef = db.doc(`clubs/${clubId}`)
  const targetRef = clubRef.collection('members').doc(memberUid)
  await db.runTransaction(async (transaction) => {
    const [clubSnapshot, actorSnapshot, targetSnapshot] = await Promise.all([
      transaction.get(clubRef),
      transaction.get(clubRef.collection('members').doc(uid)),
      transaction.get(targetRef),
    ])
    const club = clubSnapshot.data()
    if (!club || club.status !== 'active') throw new HttpsError('not-found', 'This club is no longer available.')
    const actor = actorSnapshot.data()
    if (!actor || actor.status !== 'active' || actor.role !== 'owner') {
      throw new HttpsError('permission-denied', 'Only the club owner can change member roles.')
    }
    const target = targetSnapshot.data()
    if (!target || target.status !== 'active') {
      throw new HttpsError('not-found', 'That person is no longer a member of this club.')
    }
    if (target.role === 'owner') {
      throw new HttpsError('failed-precondition', 'The owner\'s role cannot be changed here. Transfer ownership instead.')
    }
    transaction.update(targetRef, { role, profileUpdatedAt: Timestamp.now() })
    transaction.set(db.doc(`users/${memberUid}/clubMemberships/${clubId}`), { role }, { merge: true })
  })

  return { updated: true }
})
