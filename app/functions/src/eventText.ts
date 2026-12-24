import type { DocumentData, Timestamp } from 'firebase-admin/firestore'
import { clean } from './email'

function format(date: Date, timezone: unknown, options: Intl.DateTimeFormatOptions): string {
  try {
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone: clean(timezone, 80) || 'UTC' }).format(date)
  } catch {
    return `${new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(date)} UTC`
  }
}

/** "Sunday, January 10, 2027 at 3:00 PM", on the gathering's own clock. */
export function formatStart(startsAt: Timestamp, timezone: unknown): string {
  return format(startsAt.toDate(), timezone, { dateStyle: 'full', timeStyle: 'short' })
}

/** "Sun, Jan 10" */
export function formatDay(startsAt: Timestamp, timezone: unknown): string {
  return format(startsAt.toDate(), timezone, { weekday: 'short', month: 'short', day: 'numeric' })
}

/** Place and online details on as many lines as needed, or '' when neither is set. */
export function whereText(event: DocumentData): string {
  const place = [clean(event.venueName, 160), clean(event.venueAddress, 500)].filter(Boolean).join(', ')
  const online = clean(event.onlineDetails, 1000)
  return [place, online ? `Online: ${online}` : ''].filter(Boolean).join('\n')
}
