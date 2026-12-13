import { describe, expect, it } from 'vitest'
import {
  buildIcs,
  calendarDescription,
  calendarEnd,
  calendarLocation,
  escapeIcsText,
  foldIcsLine,
  googleCalendarUrl,
  icsDate,
  icsFileName,
  type CalendarEvent,
} from './ics'

const base: CalendarEvent = {
  id: 'evt123',
  title: 'Monthly book discussion',
  startsAt: new Date('2027-01-16T20:00:00.000Z'),
  endsAt: new Date('2027-01-16T21:30:00.000Z'),
  venueName: 'Fellowship Hall',
  venueAddress: '12 Church Lane, Springfield',
  notes: 'Chapters 1-10; bring your copy.',
  status: 'scheduled',
}
const now = new Date('2026-12-01T09:05:03.000Z')
const byteLength = (text: string) => new TextEncoder().encode(text).length

/** Undo folding and split into logical lines, the way a calendar app reads the file. */
function unfold(ics: string): string[] {
  return ics.replace(/\r\n /g, '').split('\r\n')
}
function property(ics: string, name: string): string | undefined {
  return unfold(ics).find((line) => line.startsWith(`${name}:`))?.slice(name.length + 1)
}

describe('icsDate', () => {
  it('formats a UTC instant in basic format', () => {
    expect(icsDate(new Date('2027-01-06T05:07:09.000Z'))).toBe('20270106T050709Z')
  })
  it('converts other offsets to UTC', () => {
    expect(icsDate(new Date('2027-01-16T15:00:00-05:00'))).toBe('20270116T200000Z')
  })
})

describe('escapeIcsText', () => {
  it('escapes backslashes, semicolons, commas and line breaks', () => {
    expect(escapeIcsText('a\\b; c, d\ne\r\nf\rg')).toBe('a\\\\b\\; c\\, d\\ne\\nf\\ng')
  })
  it('replaces other control characters', () => {
    expect(escapeIcsText('tab\there\u0007')).toBe('tab here ')
  })
  it('leaves colons and quotes alone', () => {
    expect(escapeIcsText('Time: "7:00"')).toBe('Time: "7:00"')
  })
})

describe('foldIcsLine', () => {
  it('leaves short lines unchanged', () => {
    expect(foldIcsLine('SUMMARY:Short')).toBe('SUMMARY:Short')
    expect(foldIcsLine('x'.repeat(75))).toBe('x'.repeat(75))
  })
  it('folds at 75 octets with a leading space on continuation lines', () => {
    const folded = foldIcsLine('x'.repeat(200))
    const parts = folded.split('\r\n')
    expect(parts.map((part) => part.length)).toEqual([75, 75, 52])
    expect(parts.slice(1).every((part) => part.startsWith(' '))).toBe(true)
    expect(folded.replace(/\r\n /g, '')).toBe('x'.repeat(200))
  })
  it('counts bytes, not characters, and never splits a multi-byte character', () => {
    const line = `DESCRIPTION:${'é'.repeat(60)}${'📚'.repeat(30)}`
    const folded = foldIcsLine(line)
    for (const part of folded.split('\r\n')) expect(byteLength(part)).toBeLessThanOrEqual(75)
    expect(folded.replace(/\r\n /g, '')).toBe(line)
    expect(folded).not.toContain('�')
  })
})

describe('calendar text helpers', () => {
  it('joins venue name and address for the location', () => {
    expect(calendarLocation(base)).toBe('Fellowship Hall, 12 Church Lane, Springfield')
    expect(calendarLocation({ venueName: ' Fellowship Hall ', venueAddress: '' })).toBe('Fellowship Hall')
    expect(calendarLocation({})).toBe('')
    expect(calendarLocation({ venueName: 'Hall', venueAddress: '12 Church Lane\nUse the side door' })).toBe('Hall, 12 Church Lane, Use the side door')
  })
  it('builds the description from notes, what to bring and online details', () => {
    expect(calendarDescription({ notes: 'Notes', bringNote: 'A snack', onlineDetails: 'https://meet.example/abc' }))
      .toBe('Notes\n\nWhat to bring: A snack\n\nJoining online: https://meet.example/abc')
    expect(calendarDescription({ notes: '  ', onlineDetails: 'Zoom 123' })).toBe('Joining online: Zoom 123')
    expect(calendarDescription({})).toBe('')
  })
  it('defaults the end to two hours after the start', () => {
    expect(calendarEnd({ startsAt: base.startsAt }).toISOString()).toBe('2027-01-16T22:00:00.000Z')
    expect(calendarEnd(base).toISOString()).toBe('2027-01-16T21:30:00.000Z')
    expect(calendarEnd({ startsAt: base.startsAt, endsAt: base.startsAt }).toISOString()).toBe('2027-01-16T22:00:00.000Z')
  })
})

describe('buildIcs', () => {
  it('produces a complete calendar with one event', () => {
    expect(buildIcs(base, { now })).toBe([
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//LitSync//Gatherings//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      'UID:evt123@litsync',
      'DTSTAMP:20261201T090503Z',
      'DTSTART:20270116T200000Z',
      'DTEND:20270116T213000Z',
      'SUMMARY:Monthly book discussion',
      'LOCATION:Fellowship Hall\\, 12 Church Lane\\, Springfield',
      'DESCRIPTION:Chapters 1-10\\; bring your copy.',
      'STATUS:CONFIRMED',
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ].join('\r\n'))
  })

  it('uses CRLF line endings only', () => {
    const ics = buildIcs({ ...base, notes: 'Line one\nLine two\r\nLine three' }, { now })
    expect(ics.endsWith('\r\n')).toBe(true)
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
    expect(property(ics, 'DESCRIPTION')).toBe('Line one\\nLine two\\nLine three')
  })

  it('uses a two hour duration when there is no end time', () => {
    const ics = buildIcs({ ...base, endsAt: undefined }, { now })
    expect(property(ics, 'DTSTART')).toBe('20270116T200000Z')
    expect(property(ics, 'DTEND')).toBe('20270116T220000Z')
  })

  it('leaves out an empty location and description', () => {
    const ics = buildIcs({ id: 'a', title: 'Tea', startsAt: base.startsAt, notes: '', venueName: '' }, { now })
    expect(ics).not.toContain('LOCATION')
    expect(ics).not.toContain('DESCRIPTION')
  })

  it('includes online details and the bring note in the description', () => {
    const ics = buildIcs({ ...base, onlineDetails: 'https://meet.example/abc', bringNote: 'Cookies, please' }, { now })
    expect(property(ics, 'DESCRIPTION')).toBe(
      'Chapters 1-10\\; bring your copy.\\n\\nWhat to bring: Cookies\\, please\\n\\nJoining online: https://meet.example/abc',
    )
  })

  it('marks cancelled gatherings', () => {
    expect(property(buildIcs({ ...base, status: 'cancelled' }, { now }), 'STATUS')).toBe('CANCELLED')
  })

  it('folds long lines to at most 75 octets and survives unfolding', () => {
    const notes = `${'A long note about what we will read and eat. '.repeat(12)}Café ☕ 📚`
    const ics = buildIcs({ ...base, notes }, { now })
    for (const line of ics.split('\r\n')) expect(byteLength(line)).toBeLessThanOrEqual(75)
    expect(property(ics, 'DESCRIPTION')).toBe(escapeIcsText(notes))
  })

  it('keeps hostile titles on one logical line', () => {
    const ics = buildIcs({ ...base, title: 'Tea\r\nEND:VEVENT\nBEGIN:VEVENT' }, { now })
    expect(unfold(ics).filter((line) => line === 'END:VEVENT')).toHaveLength(1)
    expect(property(ics, 'SUMMARY')).toBe('Tea\\nEND:VEVENT\\nBEGIN:VEVENT')
  })

  it('falls back to a generic title', () => {
    expect(property(buildIcs({ ...base, title: '  ' }, { now }), 'SUMMARY')).toBe('Book club gathering')
  })
})

describe('icsFileName', () => {
  it('uses the title', () => {
    expect(icsFileName('Monthly book discussion')).toBe('Monthly book discussion.ics')
  })
  it('removes characters that are not allowed in file names', () => {
    expect(icsFileName('Tea / coffee: "Emma"?  <part 2>')).toBe('Tea coffee Emma part 2.ics')
    expect(icsFileName('..hidden')).toBe('hidden.ics')
  })
  it('falls back when nothing usable is left', () => {
    expect(icsFileName(' /// ')).toBe('Book club gathering.ics')
  })
  it('limits very long titles', () => {
    expect(icsFileName('x'.repeat(300))).toBe(`${'x'.repeat(80)}.ics`)
  })
})

describe('googleCalendarUrl', () => {
  it('builds a prefilled Google Calendar link', () => {
    const url = new URL(googleCalendarUrl({ ...base, onlineDetails: 'https://meet.example/a?b=1&c=2' }))
    expect(`${url.origin}${url.pathname}`).toBe('https://calendar.google.com/calendar/render')
    expect(url.searchParams.get('action')).toBe('TEMPLATE')
    expect(url.searchParams.get('text')).toBe('Monthly book discussion')
    expect(url.searchParams.get('dates')).toBe('20270116T200000Z/20270116T213000Z')
    expect(url.searchParams.get('location')).toBe('Fellowship Hall, 12 Church Lane, Springfield')
    expect(url.searchParams.get('details')).toBe('Chapters 1-10; bring your copy.\n\nJoining online: https://meet.example/a?b=1&c=2')
  })
  it('uses the default duration and omits empty parts', () => {
    const url = new URL(googleCalendarUrl({ id: 'a', title: 'Tea & talk', startsAt: base.startsAt }))
    expect(url.searchParams.get('dates')).toBe('20270116T200000Z/20270116T220000Z')
    expect(url.searchParams.get('text')).toBe('Tea & talk')
    expect(url.searchParams.has('details')).toBe(false)
    expect(url.searchParams.has('location')).toBe(false)
  })
})
