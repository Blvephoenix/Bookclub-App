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
const blockedArchivedAccountDelete = await callFunction('deleteAccount', {}, ownerToken)
if (blockedArchivedAccountDelete.response.ok || !/archived clubs/i.test(JSON.stringify(blockedArchivedAccountDelete.body))) {
  throw new Error('Account deletion bypassed the explicit archived-club deletion gate.')
}
const finalArchiveIndex = await adminDb.doc(`users/${uidFromIdToken(ownerToken)}/archivedClubs/${finalOwnerClub.body.result.clubId}`).get()
if (!finalArchiveIndex.exists) throw new Error('Account deletion did not archive the last-owner club before stopping.')
const deleteFinalArchive = await callFunction('deleteArchivedClub', {
  clubId: finalOwnerClub.body.result.clubId,
  confirmationName: 'Synthetic Account Deletion Club',
}, ownerToken)
if (!deleteFinalArchive.response.ok) throw new Error(`Final archived club deletion failed: ${JSON.stringify(deleteFinalArchive)}`)

const accountDelete = await callFunction('deleteAccount', {}, ownerToken)
if (!accountDelete.response.ok || accountDelete.body.result?.deleted !== true) {
  throw new Error(`Account deletion failed after memberships/archives were resolved: ${JSON.stringify(accountDelete)}`)
}
if ((await adminDb.doc(`users/${uidFromIdToken(ownerToken)}`).get()).exists) {
  throw new Error('Account profile data remains after account deletion.')
}
await adminApp.delete()

console.log('Emulator smoke checks passed: multi-club Auth, invite lifecycle/concurrency, member removal/anonymization, owner-transfer/archive safeguards, explicit archived-club deletion, and account-wide deletion.')
