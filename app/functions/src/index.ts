import { createHash, randomBytes } from 'node:crypto'
import { getApps, initializeApp } from 'firebase-admin/app'
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore'
import type { Transaction } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'

if (getApps().length === 0) initializeApp()

const db = getFirestore()
const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000
const CLUB_CREATION_WINDOW_MS = 60 * 60 * 1000
const CLUB_CREATION_LIMIT = 5
const FORMER_MEMBER_ID = 'former-member'
const RECENT_AUTH_WINDOW_SECONDS = 10 * 60

type MembershipRole = 'owner' | 'admin' | 'member'

function requireUid(request: { auth?: { uid: string } | null }): string {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Sign in is required.')
  }
  return request.auth.uid
}

function payloadRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpsError('invalid-argument', 'A request object is required.')
  }
  return value as Record<string, unknown>
}

function onlyKeys(value: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new HttpsError('invalid-argument', 'The request contains unsupported fields.')
  }
}

function requiredText(value: unknown, label: string, min: number, max: number): string {
  if (typeof value !== 'string') {
    throw new HttpsError('invalid-argument', `${label} must be text.`)
  }
  const normalized = value.trim()
  if (normalized.length < min || normalized.length > max) {
    throw new HttpsError('invalid-argument', `${label} must be between ${min} and ${max} characters.`)
  }
  return normalized
}

function optionalText(value: unknown, label: string, max: number): string {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string' || value.trim().length > max) {
    throw new HttpsError('invalid-argument', `${label} must be at most ${max} characters.`)
  }
  return value.trim()
}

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

async function requireClubAdminInTransaction(transaction: Transaction, clubId: string, uid: string) {
  const memberSnapshot = await transaction.get(db.doc(`clubs/${clubId}/members/${uid}`))
  const member = memberSnapshot.data()
  if (!memberSnapshot.exists || member?.status !== 'active' || !['owner', 'admin'].includes(member.role)) {
    throw new HttpsError('permission-denied', 'An active club owner or admin is required.')
  }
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
      profileUpdatedAt: now,
    })
    transaction.delete(userMembershipRef)
  })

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
  onlyKeys(data, ['clubId', 'maxUses'])
  const clubId = requiredText(data.clubId, 'Club ID', 1, 128)
  const maxUses = data.maxUses === undefined ? 1 : data.maxUses
  if (typeof maxUses !== 'number' || !Number.isInteger(maxUses) || maxUses < 1 || maxUses > 20) {
    throw new HttpsError('invalid-argument', 'Invitation use limit must be between 1 and 20.')
  }
  const token = randomBytes(32).toString('base64url')
  const tokenHash = invitationHash(token)
  const clubRef = db.doc(`clubs/${clubId}`)
  const invitationRef = clubRef.collection('invitations').doc()
  const tokenRef = db.doc(`inviteTokens/${tokenHash}`)
  const now = Timestamp.now()
  const expiresAt = Timestamp.fromMillis(now.toMillis() + INVITATION_LIFETIME_MS)

  await db.runTransaction(async (transaction) => {
    const [clubSnapshot] = await Promise.all([
      transaction.get(clubRef),
      requireClubAdminInTransaction(transaction, clubId, uid),
    ])
    if (!clubSnapshot.exists || clubSnapshot.data()?.status !== 'active') {
      throw new HttpsError('not-found', 'The club is unavailable.')
    }
    transaction.create(invitationRef, {
      tokenHash,
      createdBy: uid,
      createdAt: now,
      expiresAt,
      maxUses,
      useCount: 0,
      revokedAt: null,
      roleToGrant: 'member',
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
    const [invitationSnapshot, memberSnapshot, clubSnapshot, userSnapshot] = await Promise.all([
      transaction.get(invitationRef),
      transaction.get(memberRef),
      transaction.get(clubRef),
      transaction.get(userRef),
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

    const clubName = requiredText(clubSnapshot.data()?.name, 'Club name', 1, 80)
    const memberData = memberProfileWrite(profile.displayName, profile.photoURL, 'member', now)
    transaction.set(memberRef, memberData)
    transaction.set(userMembershipRef, {
      clubId,
      clubNameForSwitcher: clubName,
      role: 'member',
      status: 'active',
      joinedAt: now,
    })
    transaction.set(userRef, accountProfileWrite(userSnapshot.exists, profile.displayName, profile.photoURL, now), { merge: true })
    transaction.update(invitationRef, { useCount: invitation.useCount + 1 })
    if (invitation.useCount + 1 >= invitation.maxUses) transaction.delete(tokenRef)
    joinedClubId = clubId
  })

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
  await archivedIndexRef.delete()
  return { deleted: true, clubId }
})

export const deleteAccount = onCall(async (request) => {
  const uid = requireUid(request)
  await requireRecentAuthentication(request)

  const membershipsRef = db.collection(`users/${uid}/clubMemberships`)
  const initialMemberships = await membershipsRef.get()
  for (const membership of initialMemberships.docs) {
    const clubId = membership.id
    const memberSnapshot = await db.doc(`clubs/${clubId}/members/${uid}`).get()
    if (memberSnapshot.exists && memberSnapshot.data()?.status === 'active' && memberSnapshot.data()?.role === 'owner') {
      const activeMembers = await db.collection(`clubs/${clubId}/members`).where('status', '==', 'active').get()
      if (activeMembers.size > 1) {
        throw new HttpsError('failed-precondition', 'Transfer ownership of every club with other active members before deleting your account.')
      }
    }
  }

  for (const membership of initialMemberships.docs) {
    const memberSnapshot = await db.doc(`clubs/${membership.id}/members/${uid}`).get()
    if (memberSnapshot.exists && memberSnapshot.data()?.status === 'active') {
      await exitClubMembership(membership.id, uid, uid, true)
    } else {
      await membership.ref.delete()
    }
  }

  const archivedClubs = await db.collection(`users/${uid}/archivedClubs`).get()
  if (!archivedClubs.empty) {
    throw new HttpsError('failed-precondition', 'Permanently delete your archived clubs before deleting your account.')
  }

  await db.recursiveDelete(db.doc(`users/${uid}`))
  const { getAuth } = await import('firebase-admin/auth')
  await getAuth().deleteUser(uid)
  return { deleted: true }
})
