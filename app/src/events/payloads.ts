import { deleteField, serverTimestamp, Timestamp, type FieldValue } from 'firebase/firestore'
import { parseZonedDateTimeInput, toLocalDateTimeInput, type ClubEvent, type EventFields } from '../lib/events'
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
export function eventCreatePayload(fields: EventFields, uid: string, seriesId?: string): Record<string, unknown> {
  const optional: Partial<Record<OptionalKey, string>> = {}
  for (const key of OPTIONAL_TEXT_KEYS) if (fields[key]) optional[key] = fields[key]
  return {
    ...requiredFields(fields),
    ...(fields.endsAt ? { endsAt: Timestamp.fromDate(fields.endsAt) } : {}),
    ...optional,
    ...(seriesId ? { seriesId } : {}),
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

/** Details that stay the same from one date to the next. Host and book are chosen per date. */
const SERIES_TEXT_KEYS = ['title', 'venueName', 'venueAddress', 'onlineDetails', 'bringNote', 'notes'] as const

/**
 * Carries an edit of one gathering over to a later date in the same series.
 * Only what the organizer actually changed is copied; each date keeps its own
 * day, host and book. Returns null when there is nothing to copy.
 */
export function seriesUpdatePayload(original: ClubEvent, fields: EventFields, later: ClubEvent): Record<string, unknown> | null {
  const changes: Record<string, unknown> = {}
  for (const key of SERIES_TEXT_KEYS) {
    if (fields[key] === (original[key] ?? '')) continue
    changes[key] = fields[key] || (key === 'venueName' || key === 'notes' || key === 'title' ? '' : deleteField())
  }
  const clock = (date: Date, timezone: string) => toLocalDateTimeInput(date, timezone).slice(11)
  const newClock = clock(fields.startsAt, fields.timezone)
  const oldLength = original.endsAt ? original.endsAt.getTime() - original.startsAt.getTime() : 0
  const newLength = fields.endsAt ? fields.endsAt.getTime() - fields.startsAt.getTime() : 0
  if (newClock !== clock(original.startsAt, original.timezone) || newLength !== oldLength) {
    const startsAt = parseZonedDateTimeInput(`${toLocalDateTimeInput(later.startsAt, later.timezone).slice(0, 10)}T${newClock}`, later.timezone)
    changes.startsAt = Timestamp.fromDate(startsAt)
    changes.endsAt = newLength ? Timestamp.fromMillis(startsAt.getTime() + newLength) : deleteField()
  }
  return Object.keys(changes).length > 0 ? { ...changes, updatedAt: serverTimestamp() } : null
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
