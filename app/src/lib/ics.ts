/**
 * Builds calendar files (RFC 5545) and calendar links for a gathering so
 * members can add it to the calendar they already use.
 */
export type CalendarEvent = {
  id: string
  title: string
  startsAt: Date
  endsAt?: Date
  venueName?: string
  venueAddress?: string
  onlineDetails?: string
  notes?: string
  bringNote?: string
  status?: 'scheduled' | 'cancelled'
}

/** Used when a gathering has no end time. */
export const DEFAULT_EVENT_DURATION_MS = 2 * 60 * 60 * 1000

const encoder = new TextEncoder()

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0')
}

/** A UTC date-time in the basic format calendars expect, e.g. 20270116T200000Z. */
export function icsDate(date: Date): string {
  return `${pad(date.getUTCFullYear(), 4)}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`
    + `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
}

/** Escapes free text for a TEXT property value (RFC 5545 section 3.3.11). */
export function escapeIcsText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    // Control characters other than line breaks are not allowed in TEXT values.
    // oxlint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n')
}

/**
 * Folds one content line so no physical line is longer than 75 octets
 * (RFC 5545 section 3.1). Continuation lines start with a single space, and a
 * multi-byte character is never split.
 */
export function foldIcsLine(line: string): string {
  const pieces: string[] = []
  let current = ''
  let currentBytes = 0
  let limit = 75
  for (const character of line) {
    const size = encoder.encode(character).length
    if (currentBytes + size > limit) {
      pieces.push(current)
      current = ''
      currentBytes = 0
      limit = 74 // the leading space of a continuation line counts too
    }
    current += character
    currentBytes += size
  }
  pieces.push(current)
  return pieces.join('\r\n ')
}

/** The end of the gathering: its own end time, or two hours after the start. */
export function calendarEnd(event: Pick<CalendarEvent, 'startsAt' | 'endsAt'>): Date {
  if (event.endsAt && event.endsAt.getTime() > event.startsAt.getTime()) return event.endsAt
  return new Date(event.startsAt.getTime() + DEFAULT_EVENT_DURATION_MS)
}

export function calendarLocation(event: Pick<CalendarEvent, 'venueName' | 'venueAddress'>): string {
  // Calendars show the location on one line, so line breaks in directions become commas.
  return [event.venueName, event.venueAddress]
    .map((part) => (part ?? '').trim().replace(/\s*[\r\n]+\s*/g, ', '))
    .filter(Boolean)
    .join(', ')
}

export function calendarDescription(event: Pick<CalendarEvent, 'notes' | 'bringNote' | 'onlineDetails'>): string {
  const notes = event.notes?.trim()
  const bringNote = event.bringNote?.trim()
  const online = event.onlineDetails?.trim()
  return [
    notes,
    bringNote ? `What to bring: ${bringNote}` : '',
    online ? `Joining online: ${online}` : '',
  ].filter(Boolean).join('\n\n')
}

/** A complete .ics file for one gathering. `now` is only injectable for tests. */
export function buildIcs(event: CalendarEvent, options: { now?: Date } = {}): string {
  const location = calendarLocation(event)
  const description = calendarDescription(event)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LitSync//Gatherings//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(event.id)}@litsync`,
    `DTSTAMP:${icsDate(options.now ?? new Date())}`,
    `DTSTART:${icsDate(event.startsAt)}`,
    `DTEND:${icsDate(calendarEnd(event))}`,
    `SUMMARY:${escapeIcsText(event.title.trim() || 'Book club gathering')}`,
    ...(location ? [`LOCATION:${escapeIcsText(location)}`] : []),
    ...(description ? [`DESCRIPTION:${escapeIcsText(description)}`] : []),
    `STATUS:${event.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`
}

/** A safe download name such as "Monthly book discussion.ics". */
export function icsFileName(title: string): string {
  const cleaned = title
    // oxlint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 80)
    .trim()
  return `${cleaned || 'Book club gathering'}.ics`
}

/** A link that opens Google Calendar with the gathering already filled in. */
export function googleCalendarUrl(event: CalendarEvent): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title.trim() || 'Book club gathering',
    dates: `${icsDate(event.startsAt)}/${icsDate(calendarEnd(event))}`,
  })
  const description = calendarDescription(event)
  const location = calendarLocation(event)
  if (description) params.set('details', description)
  if (location) params.set('location', location)
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}
