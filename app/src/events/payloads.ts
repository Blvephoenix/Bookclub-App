import { deleteField, serverTimestamp, Timestamp, type FieldValue } from 'firebase/firestore'
import type { EventFields } from '../lib/events'
import { rsvpFields, type RsvpStatus } from '../lib/rsvp'

/**
 * The exact documents this feature writes. The security rules only accept the
 * known keys, need `updatedAt` to be the server time and reject `undefined`,
 * so optional values are either left out (create) or removed with
 * `deleteField()` (update).
 */
type OptionalKey = 'venueAddress' | 'onlineDetails' | 'hostUid' | 'bookId' | 'bringNote'
const OPTIONAL_TEXT_KEYS: readonly OptionalKey[] = ['venueAddress', 'onlineDetails', 'hostUid', 'bookId', 'bringNote']

function requiredFields(fields: EventFields) {
  return {
    title: fields.title,
    startsAt: Timestamp.fromDate(fields.startsAt),
    timezone: fields.timezone,
    venueName: fields.venueName,
    notes: fields.notes,
    updatedAt: serverTimestamp(),
  }
}

/** New gathering: always starts as scheduled; blank optional fields are left out. */
export function eventCreatePayload(fields: EventFields, uid: string): Record<string, unknown> {
  const optional: Partial<Record<OptionalKey, string>> = {}
  for (const key of OPTIONAL_TEXT_KEYS) if (fields[key]) optional[key] = fields[key]
  return {
    ...requiredFields(fields),
    ...(fields.endsAt ? { endsAt: Timestamp.fromDate(fields.endsAt) } : {}),
    ...optional,
    status: 'scheduled',
    createdBy: uid,
    createdAt: serverTimestamp(),
  }
}

/** Edit: never touches status, recap, createdBy or createdAt; blank optional fields are removed. */
export function eventUpdatePayload(fields: EventFields): Record<string, unknown> {
  const optional: Partial<Record<OptionalKey, string | FieldValue>> = {}
  for (const key of OPTIONAL_TEXT_KEYS) optional[key] = fields[key] || deleteField()
  return {
    ...requiredFields(fields),
    endsAt: fields.endsAt ? Timestamp.fromDate(fields.endsAt) : deleteField(),
    ...optional,
  }
}

export function eventStatusPayload(status: 'scheduled' | 'cancelled'): Record<string, unknown> {
  return { status, updatedAt: serverTimestamp() }
}

export function eventRecapPayload(recap: string): Record<string, unknown> {
  return { recap: recap.trim() || deleteField(), updatedAt: serverTimestamp() }
}

/** The whole rsvp document (written with setDoc, replacing any earlier reply). */
export function rsvpPayload(status: RsvpStatus, bringing = ''): Record<string, unknown> {
  return { ...rsvpFields(status, bringing), updatedAt: serverTimestamp() }
}
