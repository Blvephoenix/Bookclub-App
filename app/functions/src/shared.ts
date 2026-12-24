import { getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import type { DocumentData, DocumentReference, Transaction } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'

if (getApps().length === 0) initializeApp()

export const db = getFirestore()
export const FORMER_MEMBER_ID = 'former-member'

export type MembershipRole = 'owner' | 'admin' | 'member'

export function requireUid(request: { auth?: { uid: string } | null }): string {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Sign in is required.')
  }
  return request.auth.uid
}

export function payloadRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpsError('invalid-argument', 'A request object is required.')
  }
  return value as Record<string, unknown>
}

export function onlyKeys(value: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new HttpsError('invalid-argument', 'The request contains unsupported fields.')
  }
}

export function requiredText(value: unknown, label: string, min: number, max: number): string {
  if (typeof value !== 'string') {
    throw new HttpsError('invalid-argument', `${label} must be text.`)
  }
  const normalized = value.trim()
  if (normalized.length < min || normalized.length > max) {
    throw new HttpsError('invalid-argument', `${label} must be between ${min} and ${max} characters.`)
  }
  return normalized
}

export function optionalText(value: unknown, label: string, max: number): string {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string' || value.trim().length > max) {
    throw new HttpsError('invalid-argument', `${label} must be at most ${max} characters.`)
  }
  return value.trim()
}

/** Reads a document ID from a request. IDs never contain a slash, so they are safe to place in a path. */
export function requiredId(value: unknown, label: string): string {
  const id = requiredText(value, label, 1, 128)
  if (id.includes('/') || id === '.' || id === '..') {
    throw new HttpsError('invalid-argument', `${label} is not valid.`)
  }
  return id
}

export function isEmulator(): boolean {
  return process.env.FUNCTIONS_EMULATOR === 'true'
}

export function stringList(value: unknown, maxItems = 50): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim())
    .slice(0, maxItems)
}

export async function requireClubAdminInTransaction(transaction: Transaction, clubId: string, uid: string) {
  const memberSnapshot = await transaction.get(db.doc(`clubs/${clubId}/members/${uid}`))
  const member = memberSnapshot.data()
  if (!memberSnapshot.exists || member?.status !== 'active' || !['owner', 'admin'].includes(member.role)) {
    throw new HttpsError('permission-denied', 'An active club owner or admin is required.')
  }
}

export type ActiveMembership = { role: MembershipRole; member: DocumentData; club: DocumentData }

/** Confirms the caller belongs to an active club and returns their member profile with the club record. */
export async function requireActiveMember(clubId: string, uid: string): Promise<ActiveMembership> {
  const [clubSnapshot, memberSnapshot] = await Promise.all([
    db.doc(`clubs/${clubId}`).get(),
    db.doc(`clubs/${clubId}/members/${uid}`).get(),
  ])
  const member = memberSnapshot.data()
  const club = clubSnapshot.data()
  if (!member || member.status !== 'active' || !club || club.status !== 'active') {
    throw new HttpsError('permission-denied', 'Only members of this club can do that.')
  }
  const role: MembershipRole = member.role === 'owner' || member.role === 'admin' ? member.role : 'member'
  return { role, member, club }
}

/** Applies one write per reference in batches that stay under the Firestore batch limit. */
export async function batchWrite(
  refs: DocumentReference[],
  apply: (batch: FirebaseFirestore.WriteBatch, ref: DocumentReference) => void,
  /** How many writes `apply` makes for each reference. */
  writesEach = 1,
) {
  const size = Math.floor(400 / writesEach)
  for (let start = 0; start < refs.length; start += size) {
    const batch = db.batch()
    for (const ref of refs.slice(start, start + size)) apply(batch, ref)
    await batch.commit()
  }
}
