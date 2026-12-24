import { createHash, randomBytes } from 'node:crypto'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import {
  FORMER_MEMBER_ID,
  batchWrite,
  db,
  onlyKeys,
  optionalText,
  payloadRecord,
  requireClubAdminInTransaction,
  requireUid,
  requiredId,
  requiredText,
} from './shared'
import type { MembershipRole } from './shared'
import { allowedBy, pairsFromData, reassignAfterLeaving } from './matching'
import { detailsToCarryOver, giftNotes, moveGiftNotes } from './people'

const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000
const CLUB_CREATION_WINDOW_MS = 60 * 60 * 1000
const CLUB_CREATION_LIMIT = 5
const RECENT_AUTH_WINDOW_SECONDS = 10 * 60
const INVITATION_MAX_USES = 50

function userProfileFromToken(token: Record<string, unknown>) {
  const displayName = typeof token.name === 'string' && token.name.trim()
    ? token.name.trim().slice(0, 80)
    : 'Book club member'
  const photoURL = typeof token.picture === 'string' && token.picture.startsWith('https://')
    ? token.picture.slice(0, 2048)
    : undefined
  return { displayName, photoURL }
}

function accountProfileWrite(
  snapshotExists: boolean,
  displayName: string,
  photoURL: string | undefined,
  now: Timestamp,
) {
  const profile: Record<string, unknown> = {
    displayName,
    updatedAt: now,
  }
  if (photoURL) profile.photoURL = photoURL
  if (!snapshotExists) profile.createdAt = now
  return profile
}

function memberProfileWrite(
  displayName: string,
  photoURL: string | undefined,
  role: MembershipRole,
  now: Timestamp,
) {
  const profile: Record<string, unknown> = {
    displayName,
    role,
    status: 'active',
    joinedAt: now,
    favoriteAuthors: [],
    favoriteBooks: [],
    genres: [],
    hobbies: [],
    about: '',
    profileUpdatedAt: now,
  }
  if (photoURL) profile.photoURL = photoURL
  return profile
}

function invitationHash(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

async function anonymizeContributionField(clubId: string, collectionName: string, field: string, uid: string) {
  const matches = await db.collection(`clubs/${clubId}/${collectionName}`).where(field, '==', uid).get()
  for (let start = 0; start < matches.docs.length; start += 400) {
    const batch = db.batch()
    for (const snapshot of matches.docs.slice(start, start + 400)) {
      batch.update(snapshot.ref, { [field]: FORMER_MEMBER_ID })
    }
    await batch.commit()
  }
}

async function anonymizeMemberContributions(clubId: string, uid: string) {
  await Promise.all([
    anonymizeContributionField(clubId, 'books', 'createdBy', uid),
    anonymizeContributionField(clubId, 'events', 'createdBy', uid),
    anonymizeContributionField(clubId, 'events', 'hostUid', uid),
    anonymizeContributionField(clubId, 'readingHistory', 'addedBy', uid),
    anonymizeContributionField(clubId, 'recommendations', 'recommendedBy', uid),
    anonymizeContributionField(clubId, 'recommendations', 'statusUpdatedBy', uid),
    anonymizeContributionField(clubId, 'polls', 'createdBy', uid),
    anonymizeContributionField(clubId, 'datePolls', 'createdBy', uid),
    anonymizeContributionField(clubId, 'people', 'addedBy', uid),
    anonymizeContributionField(clubId, 'exchanges', 'createdBy', uid),
  ])

  const invitations = await db.collection(`clubs/${clubId}/invitations`).where('createdBy', '==', uid).get()
  for (let start = 0; start < invitations.docs.length; start += 400) {
    const batch = db.batch()
    for (const snapshot of invitations.docs.slice(start, start + 400)) {
      const tokenHash = snapshot.data().tokenHash
      if (typeof tokenHash === 'string') batch.delete(db.doc(`inviteTokens/${tokenHash}`))
      batch.update(snapshot.ref, { createdBy: FORMER_MEMBER_ID, revokedAt: Timestamp.now() })
    }
    await batch.commit()
  }

  const clubRef = db.doc(`clubs/${clubId}`)
  const clubSnapshot = await clubRef.get()
  if (clubSnapshot.exists && clubSnapshot.data()?.createdBy === uid) {
    await clubRef.update({ createdBy: FORMER_MEMBER_ID, updatedAt: FieldValue.serverTimestamp() })
  }
}

/**
 * Deletes everything a departing member wrote about themself: RSVPs, book
 * ratings, comments, poll votes, gift plans, and gift-exchange sign-ups. Matches in exchanges that
 * have already been drawn are repaired first by releaseFromGiftExchanges.
 */
async function deleteMemberActivity(clubId: string, uid: string) {
  const clubRef = db.doc(`clubs/${clubId}`)
  const [events, polls, datePolls, exchanges, reviews, comments] = await Promise.all([
    clubRef.collection('events').select().get(),
    clubRef.collection('polls').select().get(),
    clubRef.collection('datePolls').select().get(),
    clubRef.collection('exchanges').select().get(),
    clubRef.collection('reviews').where('uid', '==', uid).select().get(),
    clubRef.collection('comments').where('uid', '==', uid).select().get(),
  ])
  // Gift plans about them, and the ones they wrote about anyone else.
  const [members, people, plansForThem] = await Promise.all([
    clubRef.collection('members').select().get(),
    clubRef.collection('people').select().get(),
    giftNotes(clubId, uid).select().get(),
  ])
  const plansByThem = await Promise.all([...members.docs, ...people.docs].filter((entry) => entry.id !== uid)
    .map((entry) => giftNotes(clubId, entry.id).where('uid', '==', uid).select().get()))
  const refs = [
    ...plansForThem.docs.map((note) => note.ref),
    ...plansByThem.flatMap((notes) => notes.docs.map((note) => note.ref)),
    ...events.docs.map((event) => event.ref.collection('rsvps').doc(uid)),
    ...polls.docs.map((poll) => poll.ref.collection('votes').doc(uid)),
    ...datePolls.docs.map((poll) => poll.ref.collection('answers').doc(uid)),
    ...exchanges.docs.flatMap((exchange) => [
      exchange.ref.collection('participants').doc(uid),
      exchange.ref.collection('assignments').doc(uid),
    ]),
    ...reviews.docs.map((review) => review.ref),
    ...comments.docs.map((comment) => comment.ref),
  ]
  await batchWrite(refs, (batch, ref) => batch.delete(ref))
}

/**
 * When someone leaves after names were drawn, whoever drew them takes over the
 * leaver's recipient, so everybody still in the exchange both gives and
 * receives. `reassignedAt` lets the app tell that one person their match changed.
 */
async function releaseFromGiftExchanges(clubId: string, uid: string) {
  const drawn = await db.collection(`clubs/${clubId}/exchanges`).where('status', '==', 'drawn').select().get()
  for (const exchange of drawn.docs) {
    await db.runTransaction(async (transaction) => {
      const assignmentsRef = exchange.ref.collection('assignments')
      const [assignments, exclusions] = await Promise.all([
        transaction.get(assignmentsRef),
        transaction.get(exchange.ref.collection('settings').doc('exclusions')),
      ])
      const recipientOf = new Map(assignments.docs.map((entry) => [entry.id, entry.data().recipientUid as string]))
      const changes = reassignAfterLeaving(recipientOf, uid, allowedBy(pairsFromData(exclusions.data()?.pairs)))
      if (recipientOf.has(uid)) transaction.delete(assignmentsRef.doc(uid))
      for (const [giverUid, recipientUid] of changes) {
        if (recipientUid === null) transaction.delete(assignmentsRef.doc(giverUid))
        else transaction.set(assignmentsRef.doc(giverUid), { recipientUid, reassignedAt: Timestamp.now() }, { merge: true })
      }
    })
  }
}

/** Where a user's removal from a club is noted. Server-only, and erased with the account. */
function removalRef(uid: string, clubId: string) {
  return db.doc(`users/${uid}/removedFrom/${clubId}`)
}

type MembershipExitResult = { clubId: string; clubName: string; archived: boolean }

async function exitClubMembership(clubId: string, targetUid: string, actorUid: string, isSelfLeave: boolean): Promise<MembershipExitResult> {
  const clubRef = db.doc(`clubs/${clubId}`)
  const targetMemberRef = db.doc(`clubs/${clubId}/members/${targetUid}`)
  const actorMemberRef = db.doc(`clubs/${clubId}/members/${actorUid}`)
  const userMembershipRef = db.doc(`users/${targetUid}/clubMemberships/${clubId}`)
  const archivedClubRef = db.doc(`users/${targetUid}/archivedClubs/${clubId}`)
  const now = Timestamp.now()
  let clubName = ''
  let archived = false

  await db.runTransaction(async (transaction) => {
    const [clubSnapshot, actorSnapshot, targetSnapshot, activeMembers] = await Promise.all([
      transaction.get(clubRef),
      transaction.get(actorMemberRef),
      transaction.get(targetMemberRef),
      transaction.get(clubRef.collection('members').where('status', '==', 'active')),
    ])
    if (!clubSnapshot.exists || clubSnapshot.data()?.status !== 'active') {
      throw new HttpsError('not-found', 'The active club was not found.')
    }
    if (!actorSnapshot.exists || actorSnapshot.data()?.status !== 'active') {
      throw new HttpsError('permission-denied', 'An active club membership is required.')
    }
    if (!targetSnapshot.exists) throw new HttpsError('not-found', 'The member profile was not found.')
    const actor = actorSnapshot.data()!
    const target = targetSnapshot.data()!
    if (target.status !== 'active') throw new HttpsError('failed-precondition', 'This member is already leaving the club.')

    if (isSelfLeave) {
      if (actorUid !== targetUid) throw new HttpsError('permission-denied', 'You can only leave your own membership.')
    } else {
      if (!['owner', 'admin'].includes(actor.role)) throw new HttpsError('permission-denied', 'An owner or admin is required.')
      if (target.role === 'owner') throw new HttpsError('failed-precondition', 'Transfer ownership before removing the owner.')
      if (actor.role === 'admin' && target.role === 'admin') {
        throw new HttpsError('permission-denied', 'Only the club owner can remove another admin.')
      }
      if (actorUid === targetUid) throw new HttpsError('invalid-argument', 'Use the leave-club action for your own membership.')
    }

    clubName = requiredText(clubSnapshot.data()?.name, 'Club name', 1, 80)
    if (activeMembers.size === 1 && target.role !== 'owner') {
      throw new HttpsError('failed-precondition', 'The last active member cannot leave an active club without its owner.')
    }
    if (target.role === 'owner') {
      if (activeMembers.size > 1) {
        throw new HttpsError('failed-precondition', 'Transfer ownership to an active member before leaving.')
      }
      if (activeMembers.size !== 1 || activeMembers.docs[0].id !== targetUid) {
        throw new HttpsError('failed-precondition', 'The club owner state is inconsistent; contact support.')
      }
      archived = true
      transaction.update(clubRef, {
        status: 'archived',
        ownerUid: FieldValue.delete(),
        archivedBy: targetUid,
        archivedAt: now,
        ...(clubSnapshot.data()?.createdBy === targetUid ? { createdBy: FORMER_MEMBER_ID } : {}),
        updatedAt: now,
      })
      transaction.set(archivedClubRef, {
        clubId,
        clubName,
        archivedAt: now,
        status: 'archived',
      })
    }

    transaction.update(targetMemberRef, {
      status: 'removed',
      role: 'member',
      displayName: FORMER_MEMBER_ID,
      photoURL: FieldValue.delete(),
      favoriteAuthors: [],
      favoriteBooks: [],
      genres: [],
      hobbies: [],
      about: '',
      sharedLocationLabel: FieldValue.delete(),
      birthdayMonth: FieldValue.delete(),
      birthdayDay: FieldValue.delete(),
      favoriteTreats: FieldValue.delete(),
      favoriteDrinks: FieldValue.delete(),
      favoriteStores: FieldValue.delete(),
      wishlist: FieldValue.delete(),
      giftAvoid: FieldValue.delete(),
      emailReminders: FieldValue.delete(),
      emailUpdates: FieldValue.delete(),
      emailBirthdays: FieldValue.delete(),
      profileUpdatedAt: now,
    })
    transaction.delete(userMembershipRef)
    // Someone an organizer removed must not get back in with a link made before
    // the removal. A newer invitation still lets them return.
    if (!isSelfLeave) transaction.set(removalRef(targetUid, clubId), { clubId, removedAt: now })
  })

  await releaseFromGiftExchanges(clubId, targetUid)
  await deleteMemberActivity(clubId, targetUid)
  await anonymizeMemberContributions(clubId, targetUid)
  await targetMemberRef.delete()
  return { clubId, clubName, archived }
}

async function requireRecentAuthentication(request: { auth?: { token: Record<string, unknown> } | null }) {
  const authTime = Number(request.auth?.token.auth_time)
  const nowSeconds = Math.floor(Date.now() / 1000)
  if (!Number.isFinite(authTime) || nowSeconds - authTime > RECENT_AUTH_WINDOW_SECONDS) {
    throw new HttpsError('failed-precondition', 'Sign in again before deleting your account.')
  }
}

export const emulatorHealthCheck = onCall((request) => {
  requireUid(request)
  return { ok: true }
})

export const createClub = onCall(async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['name', 'description', 'timezone'])
  const name = requiredText(data.name, 'Club name', 2, 80)
  const description = optionalText(data.description, 'Description', 300)
  const timezone = optionalText(data.timezone, 'Timezone', 80) || 'UTC'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone })
  } catch {
    throw new HttpsError('invalid-argument', 'Timezone must be a valid IANA timezone.')
  }

  const token = request.auth?.token ?? {}
  const profile = userProfileFromToken(token)
  const userRef = db.doc(`users/${uid}`)
  const rateLimitRef = db.doc(`users/${uid}/rateLimits/clubCreation`)
  const clubRef = db.collection('clubs').doc()
  const memberRef = db.doc(`clubs/${clubRef.id}/members/${uid}`)
  const userMembershipRef = db.doc(`users/${uid}/clubMemberships/${clubRef.id}`)
  const now = Timestamp.now()

  await db.runTransaction(async (transaction) => {
    const rateSnapshot = await transaction.get(rateLimitRef)
    const userSnapshot = await transaction.get(userRef)
    const rate = rateSnapshot.data()
    const currentTime = Date.now()
    const windowStartedAt = typeof rate?.windowStartedAtMs === 'number' ? rate.windowStartedAtMs : 0
    const windowCount = typeof rate?.windowCount === 'number' ? rate.windowCount : 0
    const withinWindow = currentTime - windowStartedAt < CLUB_CREATION_WINDOW_MS

    if (withinWindow && windowCount >= CLUB_CREATION_LIMIT) {
      throw new HttpsError('resource-exhausted', 'Too many clubs created recently. Try again later.')
    }

    const nextWindowStartedAt = withinWindow ? windowStartedAt : currentTime
    const nextWindowCount = withinWindow ? windowCount + 1 : 1

    transaction.create(clubRef, {
      name,
      description,
      timezone,
      status: 'active',
      ownerUid: uid,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
    })
    transaction.create(memberRef, memberProfileWrite(profile.displayName, profile.photoURL, 'owner', now))
    transaction.create(userMembershipRef, {
      clubId: clubRef.id,
      clubNameForSwitcher: name,
      role: 'owner',
      status: 'active',
      joinedAt: now,
    })
    transaction.set(userRef, accountProfileWrite(userSnapshot.exists, profile.displayName, profile.photoURL, now), { merge: true })
    transaction.set(rateLimitRef, {
      windowStartedAtMs: nextWindowStartedAt,
      windowCount: nextWindowCount,
      updatedAt: FieldValue.serverTimestamp(),
    })
  })

  return { clubId: clubRef.id, name, role: 'owner' as const }
})

export const createClubInvitation = onCall(async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['clubId', 'maxUses', 'personId'])
  const clubId = requiredText(data.clubId, 'Club ID', 1, 128)
  const maxUses = data.maxUses === undefined ? 1 : data.maxUses
  if (typeof maxUses !== 'number' || !Number.isInteger(maxUses) || maxUses < 1 || maxUses > INVITATION_MAX_USES) {
    throw new HttpsError('invalid-argument', `An invitation can be used between 1 and ${INVITATION_MAX_USES} times.`)
  }
  const personId = data.personId === undefined ? undefined : requiredId(data.personId, 'Person')
  if (personId && maxUses !== 1) throw new HttpsError('invalid-argument', 'An invitation for one person can be used once.')
  const token = randomBytes(32).toString('base64url')
  const tokenHash = invitationHash(token)
  const clubRef = db.doc(`clubs/${clubId}`)
  const invitationRef = clubRef.collection('invitations').doc()
  const tokenRef = db.doc(`inviteTokens/${tokenHash}`)
  const now = Timestamp.now()
  const expiresAt = Timestamp.fromMillis(now.toMillis() + INVITATION_LIFETIME_MS)

  await db.runTransaction(async (transaction) => {
    const [clubSnapshot, , personSnapshot] = await Promise.all([
      transaction.get(clubRef),
      requireClubAdminInTransaction(transaction, clubId, uid),
      personId ? transaction.get(clubRef.collection('people').doc(personId)) : null,
    ])
    if (!clubSnapshot.exists || clubSnapshot.data()?.status !== 'active') {
      throw new HttpsError('not-found', 'The club is unavailable.')
    }
    if (personSnapshot && !personSnapshot.exists) throw new HttpsError('not-found', 'That page could not be found.')
    transaction.create(invitationRef, {
      tokenHash,
      createdBy: uid,
      createdAt: now,
      expiresAt,
      maxUses,
      useCount: 0,
      revokedAt: null,
      roleToGrant: 'member',
      ...(personId ? { personId } : {}),
    })
    transaction.create(tokenRef, {
      clubId,
      invitationId: invitationRef.id,
      createdAt: now,
    })
  })

  return { invitationId: invitationRef.id, token, expiresAt: expiresAt.toDate().toISOString() }
})

export const redeemClubInvitation = onCall(async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['token'])
  const token = requiredText(data.token, 'Invitation token', 20, 200)
  const tokenHash = invitationHash(token)
  const tokenRef = db.doc(`inviteTokens/${tokenHash}`)
  const userRef = db.doc(`users/${uid}`)
  const now = Timestamp.now()
  const profile = userProfileFromToken(request.auth?.token ?? {})
  let joinedClubId = ''
  let personId = ''

  await db.runTransaction(async (transaction) => {
    const tokenSnapshot = await transaction.get(tokenRef)
    if (!tokenSnapshot.exists) throw new HttpsError('not-found', 'This invitation is invalid or no longer active.')

    const tokenData = tokenSnapshot.data()!
    const clubId = requiredText(tokenData.clubId, 'Club ID', 1, 128)
    const invitationId = requiredText(tokenData.invitationId, 'Invitation ID', 1, 128)
    const invitationRef = db.doc(`clubs/${clubId}/invitations/${invitationId}`)
    const memberRef = db.doc(`clubs/${clubId}/members/${uid}`)
    const userMembershipRef = db.doc(`users/${uid}/clubMemberships/${clubId}`)
    const clubRef = db.doc(`clubs/${clubId}`)
    const [invitationSnapshot, memberSnapshot, clubSnapshot, userSnapshot, removalSnapshot] = await Promise.all([
      transaction.get(invitationRef),
      transaction.get(memberRef),
      transaction.get(clubRef),
      transaction.get(userRef),
      transaction.get(removalRef(uid, clubId)),
    ])

    if (!invitationSnapshot.exists || !clubSnapshot.exists || clubSnapshot.data()?.status !== 'active') {
      throw new HttpsError('not-found', 'This invitation is invalid or no longer active.')
    }

    const invitation = invitationSnapshot.data()!
    if (invitation.revokedAt !== null || !(invitation.expiresAt instanceof Timestamp) || invitation.expiresAt.toMillis() <= now.toMillis()) {
      throw new HttpsError('failed-precondition', 'This invitation has expired or been revoked.')
    }
    if (typeof invitation.maxUses !== 'number' || invitation.useCount >= invitation.maxUses) {
      throw new HttpsError('resource-exhausted', 'This invitation has reached its use limit.')
    }
    if (memberSnapshot.exists && memberSnapshot.data()?.status === 'active') {
      throw new HttpsError('already-exists', 'You are already a member of this club.')
    }
    const removedAt = removalSnapshot.data()?.removedAt
    if (removedAt instanceof Timestamp
      && !(invitation.createdAt instanceof Timestamp && invitation.createdAt.toMillis() > removedAt.toMillis())) {
      throw new HttpsError('failed-precondition', 'This invitation no longer works for you. Ask the club organizer for a new one.')
    }

    // An invitation made for one person hands them the page an organizer kept for them.
    personId = typeof invitation.personId === 'string' ? invitation.personId : ''
    const personRef = personId ? clubRef.collection('people').doc(personId) : null
    const person = personRef ? (await transaction.get(personRef)).data() : undefined

    const clubName = requiredText(clubSnapshot.data()?.name, 'Club name', 1, 80)
    const memberData = memberProfileWrite(profile.displayName, profile.photoURL, 'member', now)
    transaction.set(memberRef, { ...memberData, ...(person ? detailsToCarryOver(person, memberData) : {}) })
    if (personRef && person) transaction.delete(personRef)
    transaction.set(userMembershipRef, {
      clubId,
      clubNameForSwitcher: clubName,
      role: 'member',
      status: 'active',
      joinedAt: now,
    })
    transaction.set(userRef, accountProfileWrite(userSnapshot.exists, profile.displayName, profile.photoURL, now), { merge: true })
    if (removalSnapshot.exists) transaction.delete(removalSnapshot.ref)
    transaction.update(invitationRef, { useCount: invitation.useCount + 1 })
    if (invitation.useCount + 1 >= invitation.maxUses) transaction.delete(tokenRef)
    joinedClubId = clubId
  })

  if (personId) await moveGiftNotes(joinedClubId, personId, uid)
  return { clubId: joinedClubId, role: 'member' as const }
})

export const revokeClubInvitation = onCall(async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['clubId', 'invitationId'])
  const clubId = requiredText(data.clubId, 'Club ID', 1, 128)
  const invitationId = requiredText(data.invitationId, 'Invitation ID', 1, 128)
  const invitationRef = db.doc(`clubs/${clubId}/invitations/${invitationId}`)
  await db.runTransaction(async (transaction) => {
    const [invitationSnapshot] = await Promise.all([
      transaction.get(invitationRef),
      requireClubAdminInTransaction(transaction, clubId, uid),
    ])
    if (!invitationSnapshot.exists) throw new HttpsError('not-found', 'Invitation not found.')
    const tokenHash = invitationSnapshot.data()?.tokenHash
    if (typeof tokenHash === 'string') transaction.delete(db.doc(`inviteTokens/${tokenHash}`))
    transaction.update(invitationRef, { revokedAt: Timestamp.now() })
  })

  return { revoked: true }
})

export const removeClubMember = onCall(async (request) => {
  const actorUid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['clubId', 'memberUid'])
  const clubId = requiredText(data.clubId, 'Club ID', 1, 128)
  const memberUid = requiredText(data.memberUid, 'Member ID', 1, 128)
  const result = await exitClubMembership(clubId, memberUid, actorUid, false)
  return { removed: true, clubId: result.clubId, clubName: result.clubName }
})

export const leaveClub = onCall(async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['clubId'])
  const clubId = requiredText(data.clubId, 'Club ID', 1, 128)
  const result = await exitClubMembership(clubId, uid, uid, true)
  return { left: true, clubId: result.clubId, clubName: result.clubName, archived: result.archived }
})

export const transferClubOwnership = onCall(async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['clubId', 'newOwnerUid'])
  const clubId = requiredText(data.clubId, 'Club ID', 1, 128)
  const newOwnerUid = requiredText(data.newOwnerUid, 'New owner ID', 1, 128)
  if (newOwnerUid === uid) throw new HttpsError('invalid-argument', 'Choose another active member as the new owner.')

  const clubRef = db.doc(`clubs/${clubId}`)
  const currentMemberRef = db.doc(`clubs/${clubId}/members/${uid}`)
  const newMemberRef = db.doc(`clubs/${clubId}/members/${newOwnerUid}`)
  const currentIndexRef = db.doc(`users/${uid}/clubMemberships/${clubId}`)
  const newIndexRef = db.doc(`users/${newOwnerUid}/clubMemberships/${clubId}`)
  const now = Timestamp.now()
  let clubName = ''

  await db.runTransaction(async (transaction) => {
    const [clubSnapshot, currentSnapshot, newOwnerSnapshot] = await Promise.all([
      transaction.get(clubRef),
      transaction.get(currentMemberRef),
      transaction.get(newMemberRef),
    ])
    if (!clubSnapshot.exists || clubSnapshot.data()?.status !== 'active') {
      throw new HttpsError('not-found', 'The active club was not found.')
    }
    if (!currentSnapshot.exists || currentSnapshot.data()?.status !== 'active' || currentSnapshot.data()?.role !== 'owner') {
      throw new HttpsError('permission-denied', 'Only the active club owner can transfer ownership.')
    }
    if (!newOwnerSnapshot.exists || newOwnerSnapshot.data()?.status !== 'active') {
      throw new HttpsError('failed-precondition', 'The new owner must be an active club member.')
    }

    clubName = requiredText(clubSnapshot.data()?.name, 'Club name', 1, 80)
    transaction.update(currentMemberRef, { role: 'admin', profileUpdatedAt: now })
    transaction.update(newMemberRef, { role: 'owner', profileUpdatedAt: now })
    transaction.set(currentIndexRef, { role: 'admin', status: 'active', clubNameForSwitcher: clubName }, { merge: true })
    transaction.set(newIndexRef, { role: 'owner', status: 'active', clubNameForSwitcher: clubName }, { merge: true })
    transaction.update(clubRef, { ownerUid: newOwnerUid, updatedAt: now })
  })

  return { transferred: true, clubId, clubName, newOwnerUid }
})

/** Permanently erases a club: its invitation links first, then everything stored under it. */
async function eraseClub(clubId: string) {
  const clubRef = db.doc(`clubs/${clubId}`)
  const invitations = await clubRef.collection('invitations').get()
  for (let start = 0; start < invitations.docs.length; start += 400) {
    const batch = db.batch()
    for (const invitation of invitations.docs.slice(start, start + 400)) {
      const tokenHash = invitation.data().tokenHash
      if (typeof tokenHash === 'string') batch.delete(db.doc(`inviteTokens/${tokenHash}`))
    }
    await batch.commit()
  }
  await db.recursiveDelete(clubRef)
}

export const deleteArchivedClub = onCall(async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['clubId', 'confirmationName'])
  const clubId = requiredText(data.clubId, 'Club ID', 1, 128)
  const confirmationName = requiredText(data.confirmationName, 'Confirmation name', 1, 80)
  const clubRef = db.doc(`clubs/${clubId}`)
  const archivedIndexRef = db.doc(`users/${uid}/archivedClubs/${clubId}`)
  const [clubSnapshot, indexSnapshot] = await Promise.all([clubRef.get(), archivedIndexRef.get()])

  if (!clubSnapshot.exists || clubSnapshot.data()?.status !== 'archived' || clubSnapshot.data()?.archivedBy !== uid) {
    throw new HttpsError('permission-denied', 'Only the owner who archived this club can permanently delete it.')
  }
  if (!indexSnapshot.exists) throw new HttpsError('permission-denied', 'This archived club is not listed on your account.')
  const activeMembers = await clubRef.collection('members').where('status', '==', 'active').limit(1).get()
  if (!activeMembers.empty) throw new HttpsError('failed-precondition', 'An archived club must have no active members before deletion.')
  if (clubSnapshot.data()?.name !== confirmationName) {
    throw new HttpsError('failed-precondition', 'The confirmation name does not match this archived club.')
  }

  await eraseClub(clubId)
  await archivedIndexRef.delete()
  return { deleted: true, clubId }
})

const MAX_CLUBS_TO_ERASE = 200

/**
 * Deletes the caller's account. Clubs that nobody else belongs to would be left
 * without an owner, so they are erased too, but only once the caller has named
 * them in `eraseClubIds`. Until then the call is refused with the list of those
 * clubs in the error details, and nothing at all has been changed.
 */
export const deleteAccount = onCall({ timeoutSeconds: 300 }, async (request) => {
  const uid = requireUid(request)
  const data = request.data === null || request.data === undefined ? {} : payloadRecord(request.data)
  onlyKeys(data, ['eraseClubIds'])
  const eraseClubIds = data.eraseClubIds ?? []
  if (!Array.isArray(eraseClubIds) || eraseClubIds.length > MAX_CLUBS_TO_ERASE || eraseClubIds.some((id) => typeof id !== 'string')) {
    throw new HttpsError('invalid-argument', 'The list of clubs to erase is not valid.')
  }
  await requireRecentAuthentication(request)

  const [memberships, archivedClubs] = await Promise.all([
    db.collection(`users/${uid}/clubMemberships`).get(),
    db.collection(`users/${uid}/archivedClubs`).get(),
  ])
  const clubName = (value: unknown) => (typeof value === 'string' && value ? value : 'Book club')
  const toErase = new Map(archivedClubs.docs.map((entry) => [entry.id, clubName(entry.data().clubName)]))
  const active: string[] = []
  for (const membership of memberships.docs) {
    const clubId = membership.id
    const member = (await db.doc(`clubs/${clubId}/members/${uid}`).get()).data()
    if (member?.status !== 'active') continue
    active.push(clubId)
    if (member.role !== 'owner') continue
    const activeMembers = await db.collection(`clubs/${clubId}/members`).where('status', '==', 'active').limit(2).get()
    if (activeMembers.size > 1) {
      throw new HttpsError('failed-precondition', 'Transfer ownership of every club with other active members before deleting your account.')
    }
    toErase.set(clubId, clubName(membership.data().clubNameForSwitcher))
  }
  if ([...toErase.keys()].some((clubId) => !eraseClubIds.includes(clubId))) {
    throw new HttpsError('failed-precondition', 'Confirm which clubs will be erased with your account.', {
      reason: 'confirm-erase-clubs',
      clubs: [...toErase].map(([clubId, name]) => ({ clubId, name })),
    })
  }

  for (const clubId of active) await exitClubMembership(clubId, uid, uid, true)
  for (const clubId of toErase.keys()) {
    // Only ever erase a club this person put away themself and that is truly empty.
    const club = (await db.doc(`clubs/${clubId}`).get()).data()
    if (!club) continue
    const activeMembers = await db.collection(`clubs/${clubId}/members`).where('status', '==', 'active').limit(1).get()
    if (club.status === 'archived' && club.archivedBy === uid && activeMembers.empty) await eraseClub(clubId)
  }

  await db.recursiveDelete(db.doc(`users/${uid}`))
  const { getAuth } = await import('firebase-admin/auth')
  await getAuth().deleteUser(uid)
  return { deleted: true }
})
