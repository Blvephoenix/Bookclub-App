import { deleteField, serverTimestamp, Timestamp } from 'firebase/firestore'
import { describe, expect, it } from 'vitest'
import type { ClubEvent, EventFields } from '../lib/events'
import { eventCreatePayload, eventRecapPayload, eventStatusPayload, eventUpdatePayload, rsvpPayload, seriesUpdatePayload } from './payloads'

const ALLOWED_EVENT_KEYS = [
  'title', 'startsAt', 'endsAt', 'timezone', 'venueName', 'venueAddress', 'onlineDetails', 'hostUid', 'notes', 'status',
  'createdBy', 'createdAt', 'updatedAt', 'bookId', 'recap', 'bringNote', 'seriesId',
]
const minimal: EventFields = {
  title: 'Tea', startsAt: new Date('2027-01-16T20:00:00Z'), timezone: 'America/New_York', venueName: '', venueAddress: '',
  onlineDetails: '', hostUid: '', bookId: '', bringNote: '', notes: '',
}
const full: EventFields = {
  ...minimal, endsAt: new Date('2027-01-16T21:00:00Z'), venueName: 'Hall', venueAddress: '1 Main St', onlineDetails: 'Zoom',
  hostUid: 'u2', bookId: 'b1', bringNote: 'Snacks', notes: 'Hello',
}
const isServerTime = (value: unknown) => (value as { isEqual: (other: unknown) => boolean }).isEqual(serverTimestamp())
const isDelete = (value: unknown) => (value as { isEqual: (other: unknown) => boolean }).isEqual(deleteField())
const noUndefined = (payload: Record<string, unknown>) => Object.values(payload).every((value) => value !== undefined)

describe('event payloads', () => {
  it('creates a minimal gathering with only the required keys', () => {
    const payload = eventCreatePayload(minimal, 'u1')
    expect(Object.keys(payload).sort()).toEqual(['createdAt', 'createdBy', 'notes', 'startsAt', 'status', 'timezone', 'title', 'updatedAt', 'venueName'])
    expect(payload).toMatchObject({ title: 'Tea', notes: '', venueName: '', status: 'scheduled', createdBy: 'u1', timezone: 'America/New_York' })
    expect((payload.startsAt as Timestamp).toDate()).toEqual(minimal.startsAt)
    expect(isServerTime(payload.updatedAt)).toBe(true)
    expect(isServerTime(payload.createdAt)).toBe(true)
    expect(noUndefined(payload)).toBe(true)
  })

  it('creates a full gathering with the chosen host, book and bring note', () => {
    const payload = eventCreatePayload(full, 'u1')
    expect(payload).toMatchObject({ venueAddress: '1 Main St', onlineDetails: 'Zoom', hostUid: 'u2', bookId: 'b1', bringNote: 'Snacks', createdBy: 'u1' })
    expect((payload.endsAt as Timestamp).toDate()).toEqual(full.endsAt)
    expect(Object.keys(payload).every((key) => ALLOWED_EVENT_KEYS.includes(key))).toBe(true)
    expect('recap' in payload).toBe(false)
  })

  it('updates without touching status, recap or the creation fields', () => {
    const payload = eventUpdatePayload(full)
    for (const key of ['status', 'recap', 'createdBy', 'createdAt']) expect(key in payload).toBe(false)
    expect(payload).toMatchObject({ title: 'Tea', hostUid: 'u2', bookId: 'b1', bringNote: 'Snacks', notes: 'Hello' })
    expect(isServerTime(payload.updatedAt)).toBe(true)
    expect(Object.keys(payload).every((key) => ALLOWED_EVENT_KEYS.includes(key))).toBe(true)
  })

  it('removes cleared optional fields on update instead of storing blanks', () => {
    const payload = eventUpdatePayload(minimal)
    for (const key of ['endsAt', 'venueAddress', 'onlineDetails', 'hostUid', 'bookId', 'bringNote']) expect(isDelete(payload[key])).toBe(true)
    expect(payload.notes).toBe('')
    expect(noUndefined(payload)).toBe(true)
  })

  it('builds status and recap updates', () => {
    expect(eventStatusPayload('cancelled').status).toBe('cancelled')
    expect(isServerTime(eventStatusPayload('scheduled').updatedAt)).toBe(true)
    expect(eventRecapPayload('  We laughed a lot. ').recap).toBe('We laughed a lot.')
    expect(isDelete(eventRecapPayload('   ').recap)).toBe(true)
    expect(isServerTime(eventRecapPayload('x').updatedAt)).toBe(true)
  })
})

describe('rsvp payload', () => {
  it('stores status and server time, and bringing only when given', () => {
    const plain = rsvpPayload('going')
    expect(Object.keys(plain).sort()).toEqual(['status', 'updatedAt'])
    expect(isServerTime(plain.updatedAt)).toBe(true)
    expect(rsvpPayload('maybe', ' lemon bars ')).toMatchObject({ status: 'maybe', bringing: 'lemon bars' })
    expect('bringing' in rsvpPayload('no', 'lemon bars')).toBe(false)
  })
})

describe('seriesUpdatePayload', () => {
  const original: ClubEvent = { id: 'a', title: 'Tea', startsAt: new Date('2027-02-14T20:00:00Z'), endsAt: new Date('2027-02-14T21:00:00Z'), timezone: 'America/New_York', venueName: 'Hall', notes: '', status: 'scheduled', createdBy: 'me', seriesId: 'a' }
  const later: ClubEvent = { ...original, id: 'b', startsAt: new Date('2027-03-14T19:00:00Z'), endsAt: new Date('2027-03-14T20:00:00Z'), hostUid: 'dot' }
  const same: EventFields = { ...minimal, title: 'Tea', startsAt: original.startsAt, endsAt: original.endsAt, venueName: 'Hall' }

  it('copies only what changed and leaves day, host and book alone', () => {
    expect(seriesUpdatePayload(original, same, later)).toBeNull()
    expect(seriesUpdatePayload(original, { ...same, hostUid: 'ann', bookId: 'x' }, later)).toBeNull()
    expect(seriesUpdatePayload(original, { ...same, venueName: 'Library' }, later)).toEqual({ venueName: 'Library', updatedAt: serverTimestamp() })
  })
  it('moves later dates to the new clock time, keeping it right after the clocks change', () => {
    // 3:00 PM to 4:30 PM New York time; by March 14 the clocks have gone forward.
    const changes = seriesUpdatePayload(original, { ...same, startsAt: new Date('2027-02-15T21:30:00Z'), endsAt: new Date('2027-02-15T23:00:00Z') }, later)!
    expect((changes.startsAt as Timestamp).toDate().toISOString()).toBe('2027-03-14T20:30:00.000Z')
    expect((changes.endsAt as Timestamp).toDate().toISOString()).toBe('2027-03-14T22:00:00.000Z')
  })
})
