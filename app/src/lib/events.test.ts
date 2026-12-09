import { describe, expect, it } from 'vitest'
import { formatEventDatePart, parseZonedDateTimeInput, toLocalDateTimeInput } from './events'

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
