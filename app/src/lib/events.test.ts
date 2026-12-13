import { describe, expect, it } from 'vitest'
import {
  DEFAULT_EVENT_DURATION_MS,
  describeTimeZone,
  emptyEventForm,
  eventFormFromEvent,
  eventFromData,
  formatEventDatePart,
  formatEventTimeRange,
  hasEventStarted,
  isEventOver,
  normalizeEventForm,
  parseZonedDateTimeInput,
  splitEvents,
  toLocalDateTimeInput,
} from './events'

describe('event date and timezone helpers', () => {
  it('formats instants in the event timezone across a daylight-saving boundary', () => {
    const beforeSpringForward = new Date('2026-03-08T06:30:00.000Z')
    const afterSpringForward = new Date('2026-03-08T07:30:00.000Z')

    expect(formatEventDatePart(beforeSpringForward, 'America/New_York', 'time')).toBe('1:30 AM')
    expect(formatEventDatePart(afterSpringForward, 'America/New_York', 'time')).toBe('3:30 AM')
  })

  it('converts a local event time in the selected timezone to a canonical instant', () => {
    expect(parseZonedDateTimeInput('2026-03-08T01:30', 'America/New_York').toISOString()).toBe('2026-03-08T06:30:00.000Z')
    expect(parseZonedDateTimeInput('2026-03-08T03:30', 'America/New_York').toISOString()).toBe('2026-03-08T07:30:00.000Z')
  })

  it('converts an existing instant back to the event timezone for editing', () => {
    expect(toLocalDateTimeInput(new Date('2026-03-08T06:30:00.000Z'), 'America/New_York')).toBe('2026-03-08T01:30')
    expect(toLocalDateTimeInput(new Date('2026-03-08T07:30:00.000Z'), 'America/New_York')).toBe('2026-03-08T03:30')
  })

  it('rejects nonexistent local times during the spring clock change', () => {
    expect(() => parseZonedDateTimeInput('2026-03-08T02:30', 'America/New_York')).toThrow(/clock change/)
  })

  it('rejects invalid dates and timezones', () => {
    expect(() => parseZonedDateTimeInput('2026-02-30T12:00', 'UTC')).toThrow(/valid event date/)
    expect(() => parseZonedDateTimeInput('2026-02-20T12:00', 'Not/A_Zone')).toThrow()
  })
})

describe('eventFromData', () => {
  const stamp = (iso: string) => ({ toDate: () => new Date(iso) })

  it('reads a full event document', () => {
    const event = eventFromData('e1', {
      title: 'Tea and Emma', startsAt: stamp('2027-01-16T20:00:00Z'), endsAt: stamp('2027-01-16T21:00:00Z'), timezone: 'America/New_York',
      venueName: 'Hall', venueAddress: '1 Main St', onlineDetails: 'Zoom', hostUid: 'u1', notes: 'Hi', status: 'cancelled',
      bookId: 'b1', recap: 'Lovely', bringNote: 'Snacks', createdBy: 'u2',
    })
    expect(event).toEqual({
      id: 'e1', title: 'Tea and Emma', startsAt: new Date('2027-01-16T20:00:00Z'), endsAt: new Date('2027-01-16T21:00:00Z'), timezone: 'America/New_York',
      venueName: 'Hall', venueAddress: '1 Main St', onlineDetails: 'Zoom', hostUid: 'u1', notes: 'Hi', status: 'cancelled',
      bookId: 'b1', recap: 'Lovely', bringNote: 'Snacks', createdBy: 'u2',
    })
  })

  it('fills in safe defaults and drops blank optional text', () => {
    const event = eventFromData('e1', { startsAt: stamp('2027-01-16T20:00:00Z'), hostUid: '', recap: '  ', status: 'odd' })
    expect(event).toMatchObject({ title: 'Gathering', timezone: 'UTC', venueName: '', notes: '', status: 'scheduled', createdBy: '' })
    expect(event?.hostUid).toBeUndefined()
    expect(event?.recap).toBeUndefined()
    expect(event?.endsAt).toBeUndefined()
  })

  it('returns null without a start time', () => {
    expect(eventFromData('e1', undefined)).toBeNull()
    expect(eventFromData('e1', { title: 'x' })).toBeNull()
    expect(eventFromData('e1', { startsAt: 'tomorrow' })).toBeNull()
  })
})

describe('event timing', () => {
  const at = (iso: string) => new Date(iso)
  const now = at('2027-01-16T20:30:00Z').getTime()

  it('knows when a gathering has started and when it is over', () => {
    const inProgress = { startsAt: at('2027-01-16T20:00:00Z') }
    expect(hasEventStarted(inProgress, now)).toBe(true)
    expect(isEventOver(inProgress, now)).toBe(false)
    expect(isEventOver(inProgress, now + DEFAULT_EVENT_DURATION_MS)).toBe(true)
    expect(isEventOver({ ...inProgress, endsAt: at('2027-01-16T20:15:00Z') }, now)).toBe(true)
    expect(hasEventStarted({ startsAt: at('2027-01-17T20:00:00Z') }, now)).toBe(false)
  })

  it('sorts upcoming soonest first and past newest first', () => {
    const events = [
      { id: 'next-month', startsAt: at('2027-02-16T20:00:00Z') },
      { id: 'last-year', startsAt: at('2026-01-16T20:00:00Z') },
      { id: 'tomorrow', startsAt: at('2027-01-17T20:00:00Z') },
      { id: 'last-week', startsAt: at('2027-01-09T20:00:00Z') },
      { id: 'happening-now', startsAt: at('2027-01-16T20:00:00Z') },
    ]
    const { upcoming, past } = splitEvents(events, now)
    expect(upcoming.map((event) => event.id)).toEqual(['happening-now', 'tomorrow', 'next-month'])
    expect(past.map((event) => event.id)).toEqual(['last-week', 'last-year'])
  })
})

describe('time zone wording', () => {
  it('describes a time zone in words', () => {
    expect(describeTimeZone('America/New_York', new Date('2027-01-16T20:00:00Z'))).toBe('Eastern Standard Time (America/New York)')
    expect(describeTimeZone('Not/A_Zone')).toBe('Not/A_Zone')
  })

  it('formats a time range with the zone', () => {
    const startsAt = new Date('2027-01-16T20:00:00Z')
    expect(formatEventTimeRange({ startsAt, endsAt: new Date('2027-01-16T21:30:00Z'), timezone: 'America/New_York' })).toBe('3:00 PM – 4:30 PM EST')
    expect(formatEventTimeRange({ startsAt, timezone: 'America/New_York' })).toBe('3:00 PM EST')
    expect(formatEventTimeRange({ startsAt, endsAt: new Date('2027-01-17T21:30:00Z'), timezone: 'America/New_York' })).toBe('3:00 PM EST')
  })
})

describe('event form', () => {
  const filled = {
    ...emptyEventForm('America/New_York'),
    title: '  Tea and Emma ', startsAt: '2027-01-16T15:00', endsAt: '2027-01-16T16:30', venueName: ' Hall ', notes: ' Bring a friend ',
  }

  it('starts empty in the given time zone', () => {
    expect(emptyEventForm('Europe/London')).toMatchObject({ title: '', timezone: 'Europe/London', hostUid: '', bookId: '', notes: '' })
  })

  it('normalises a filled-in form', () => {
    expect(normalizeEventForm({ ...filled, hostUid: 'u1', bookId: 'b1', bringNote: ' Snacks ' })).toEqual({
      title: 'Tea and Emma', startsAt: new Date('2027-01-16T20:00:00Z'), endsAt: new Date('2027-01-16T21:30:00Z'), timezone: 'America/New_York',
      venueName: 'Hall', venueAddress: '', onlineDetails: '', hostUid: 'u1', bookId: 'b1', bringNote: 'Snacks', notes: 'Bring a friend',
    })
  })

  it('leaves the end time out when blank', () => {
    expect('endsAt' in normalizeEventForm({ ...filled, endsAt: '' })).toBe(false)
  })

  it('explains what is wrong in plain words', () => {
    expect(() => normalizeEventForm({ ...filled, title: ' ' })).toThrow('Please give the gathering a name.')
    expect(() => normalizeEventForm({ ...filled, title: 'x'.repeat(121) })).toThrow(/under 120/)
    expect(() => normalizeEventForm({ ...filled, startsAt: '' })).toThrow(/day and time/)
    expect(() => normalizeEventForm({ ...filled, endsAt: '2027-01-16T15:00' })).toThrow(/after the start/)
    expect(() => normalizeEventForm({ ...filled, bringNote: 'x'.repeat(501) })).toThrow(/what to bring/)
    expect(() => normalizeEventForm({ ...filled, notes: 'x'.repeat(4001) })).toThrow(/shorten the notes/)
  })

  it('round-trips an event into the form in its own time zone', () => {
    const event = eventFromData('e1', {
      title: 'Tea', startsAt: new Date('2027-01-16T20:00:00Z'), endsAt: new Date('2027-01-16T21:30:00Z'), timezone: 'America/New_York',
      venueName: 'Hall', notes: '', status: 'scheduled', hostUid: 'u1', bookId: 'b1', createdBy: 'u1',
    })
    expect(event && eventFormFromEvent(event)).toEqual({
      title: 'Tea', startsAt: '2027-01-16T15:00', endsAt: '2027-01-16T16:30', timezone: 'America/New_York', venueName: 'Hall',
      venueAddress: '', onlineDetails: '', hostUid: 'u1', bookId: 'b1', bringNote: '', notes: '',
    })
  })
})
