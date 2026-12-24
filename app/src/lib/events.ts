import { DEFAULT_EVENT_DURATION_MS } from './ics'

/** Used to decide when a gathering without an end time is over (two hours after it starts). */
export { DEFAULT_EVENT_DURATION_MS }

export type EventDatePart = 'month' | 'day' | 'weekday' | 'date' | 'time'

function wallClockValue(value: string): number[] {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) throw new Error('Choose a valid event date and time.')
  const parts = match.slice(1).map(Number)
  const [year, month, day, hour, minute] = parts
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    throw new Error('Choose a valid event date and time.')
  }
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute))
  if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) {
    throw new Error('Choose a valid event date and time.')
  }
  return parts
}

function zonedWallClock(date: Date, timeZone: string): number[] {
  const values = new Map(new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date).map((part) => [part.type, part.value]))
  return (['year', 'month', 'day', 'hour', 'minute'] as const).map((part) => Number(values.get(part)))
}

export function parseZonedDateTimeInput(value: string, timeZone: string): Date {
  const [year, month, day, hour, minute] = wallClockValue(value)
  const desiredWallClock = Date.UTC(year, month - 1, day, hour, minute)
  let candidate = desiredWallClock

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const [actualYear, actualMonth, actualDay, actualHour, actualMinute] = zonedWallClock(new Date(candidate), timeZone)
    const actualWallClock = Date.UTC(actualYear, actualMonth - 1, actualDay, actualHour, actualMinute)
    const difference = desiredWallClock - actualWallClock
    if (difference === 0) return new Date(candidate)
    candidate += difference
  }

  throw new Error(`That local time does not exist in ${timeZone} because of a clock change. Choose another time.`)
}

export function toLocalDateTimeInput(date: Date, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'): string {
  const values = new Map(makeDateTimeFormatter(timeZone, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date).map((part) => [part.type, part.value]))
  return `${values.get('year')}-${values.get('month')}-${values.get('day')}T${values.get('hour')}:${values.get('minute')}`
}

export function formatEventDatePart(date: Date, timeZone: string, part: EventDatePart): string {
  const options: Intl.DateTimeFormatOptions = part === 'month'
    ? { month: 'short', timeZone }
    : part === 'day'
      ? { day: '2-digit', timeZone }
      : part === 'weekday'
        ? { weekday: 'long', timeZone }
        : part === 'time'
          ? { hour: 'numeric', minute: '2-digit', timeZone }
          : { dateStyle: 'full', timeZone }
  try {
    return new Intl.DateTimeFormat('en-US', options).format(date)
  } catch {
    const fallbackOptions = { ...options }
    delete fallbackOptions.timeZone
    return new Intl.DateTimeFormat('en-US', fallbackOptions).format(date)
  }
}

function makeDateTimeFormatter(timeZone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone })
  } catch {
    return new Intl.DateTimeFormat('en-US', options)
  }
}

// ---------------------------------------------------------------------------
// Gatherings: the event document, the editor form and list ordering.
// ---------------------------------------------------------------------------

export type EventStatus = 'scheduled' | 'cancelled'

/** clubs/{clubId}/events/{eventId}, with timestamps already turned into Dates. */
export type ClubEvent = {
  id: string
  title: string
  startsAt: Date
  endsAt?: Date
  timezone: string
  venueName: string
  venueAddress?: string
  onlineDetails?: string
  hostUid?: string
  notes: string
  status: EventStatus
  /** The book being discussed (id in clubs/{clubId}/books). */
  bookId?: string
  /** What happened, written after the gathering. */
  recap?: string
  /** What the host would like people to bring. */
  bringNote?: string
  /** Shared by gatherings that were created together as a repeating series. */
  seriesId?: string
  createdBy: string
}

export const EVENT_LIMITS = {
  title: 120,
  timezone: 80,
  venueName: 160,
  venueAddress: 500,
  onlineDetails: 1000,
  notes: 4000,
  hostUid: 128,
  bookId: 200,
  bringNote: 500,
  recap: 6000,
} as const


function toDate(value: unknown): Date | undefined {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
    const date = (value as { toDate: () => unknown }).toDate()
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date : undefined
  }
  return undefined
}

function optionalText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

/** Reads an event document defensively. Returns null when it has no usable start time. */
export function eventFromData(id: string, data: Record<string, unknown> | undefined): ClubEvent | null {
  if (!data) return null
  const startsAt = toDate(data.startsAt)
  if (!startsAt) return null
  return {
    id,
    title: typeof data.title === 'string' && data.title ? data.title : 'Gathering',
    startsAt,
    endsAt: toDate(data.endsAt),
    timezone: typeof data.timezone === 'string' && data.timezone ? data.timezone : 'UTC',
    venueName: typeof data.venueName === 'string' ? data.venueName : '',
    venueAddress: optionalText(data.venueAddress),
    onlineDetails: optionalText(data.onlineDetails),
    hostUid: optionalText(data.hostUid),
    notes: typeof data.notes === 'string' ? data.notes : '',
    status: data.status === 'cancelled' ? 'cancelled' : 'scheduled',
    bookId: optionalText(data.bookId),
    recap: optionalText(data.recap),
    bringNote: optionalText(data.bringNote),
    seriesId: optionalText(data.seriesId),
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
  }
}

/** True once the start time has passed (replies close, the recap opens). */
export function hasEventStarted(event: Pick<ClubEvent, 'startsAt'>, now: number): boolean {
  return event.startsAt.getTime() <= now
}

/** True once the gathering has finished (its end time, or two hours after the start). */
export function isEventOver(event: Pick<ClubEvent, 'startsAt' | 'endsAt'>, now: number): boolean {
  const end = event.endsAt && event.endsAt.getTime() > event.startsAt.getTime()
    ? event.endsAt.getTime()
    : event.startsAt.getTime() + DEFAULT_EVENT_DURATION_MS
  return end < now
}

/** Upcoming gatherings soonest first; past gatherings newest first. */
export function splitEvents<Event extends Pick<ClubEvent, 'startsAt' | 'endsAt'>>(events: readonly Event[], now: number): { upcoming: Event[]; past: Event[] } {
  const upcoming: Event[] = []
  const past: Event[] = []
  for (const event of events) (isEventOver(event, now) ? past : upcoming).push(event)
  upcoming.sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime())
  past.sort((left, right) => right.startsAt.getTime() - left.startsAt.getTime())
  return { upcoming, past }
}

function timeZoneName(date: Date, timeZone: string, style: 'short' | 'long'): string {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: style }).formatToParts(date).find((entry) => entry.type === 'timeZoneName')
    return part?.value ?? timeZone
  } catch {
    return timeZone
  }
}

/** "Eastern Standard Time (America/New_York)" — shown so nobody has to guess which clock applies. */
export function describeTimeZone(timeZone: string, date: Date = new Date()): string {
  const name = timeZoneName(date, timeZone, 'long')
  return name === timeZone ? timeZone : `${name} (${timeZone.replace(/_/g, ' ')})`
}

/** "3:00 PM – 4:30 PM EST", or "3:00 PM EST" when there is no end time on the same day. */
export function formatEventTimeRange(event: Pick<ClubEvent, 'startsAt' | 'endsAt' | 'timezone'>): string {
  const start = formatEventDatePart(event.startsAt, event.timezone, 'time')
  const zone = timeZoneName(event.startsAt, event.timezone, 'short')
  const sameDay = event.endsAt
    && event.endsAt.getTime() > event.startsAt.getTime()
    && formatEventDatePart(event.endsAt, event.timezone, 'date') === formatEventDatePart(event.startsAt, event.timezone, 'date')
  return sameDay && event.endsAt
    ? `${start} – ${formatEventDatePart(event.endsAt, event.timezone, 'time')} ${zone}`
    : `${start} ${zone}`
}

/** The editor's fields, all as the strings the inputs hold. */
export type EventFormValues = {
  title: string
  startsAt: string
  endsAt: string
  timezone: string
  venueName: string
  venueAddress: string
  onlineDetails: string
  hostUid: string
  bookId: string
  bringNote: string
  notes: string
}

export function emptyEventForm(timezone: string): EventFormValues {
  return { title: '', startsAt: '', endsAt: '', timezone, venueName: '', venueAddress: '', onlineDetails: '', hostUid: '', bookId: '', bringNote: '', notes: '' }
}

export function eventFormFromEvent(event: ClubEvent): EventFormValues {
  return {
    title: event.title,
    startsAt: toLocalDateTimeInput(event.startsAt, event.timezone),
    endsAt: event.endsAt ? toLocalDateTimeInput(event.endsAt, event.timezone) : '',
    timezone: event.timezone,
    venueName: event.venueName,
    venueAddress: event.venueAddress ?? '',
    onlineDetails: event.onlineDetails ?? '',
    hostUid: event.hostUid ?? '',
    bookId: event.bookId ?? '',
    bringNote: event.bringNote ?? '',
    notes: event.notes,
  }
}

/** A checked, trimmed version of the form. Optional text is '' when left blank. */
export type EventFields = {
  title: string
  startsAt: Date
  endsAt?: Date
  timezone: string
  venueName: string
  venueAddress: string
  onlineDetails: string
  hostUid: string
  bookId: string
  bringNote: string
  notes: string
}

/** Checks the form and throws an Error with a message the organizer can act on. */
export function normalizeEventForm(values: EventFormValues): EventFields {
  const title = values.title.trim()
  if (!title) throw new Error('Please give the gathering a name.')
  if (title.length > EVENT_LIMITS.title) throw new Error(`Please keep the name under ${EVENT_LIMITS.title} characters.`)
  if (!values.startsAt) throw new Error('Please choose the day and time it starts.')
  const timezone = values.timezone.trim() || 'UTC'
  if (timezone.length > EVENT_LIMITS.timezone) throw new Error('That time zone is not recognised.')
  const startsAt = parseZonedDateTimeInput(values.startsAt, timezone)
  const endsAt = values.endsAt ? parseZonedDateTimeInput(values.endsAt, timezone) : undefined
  if (endsAt && endsAt.getTime() <= startsAt.getTime()) throw new Error('The end time needs to be after the start time.')

  const fields: EventFields = {
    title,
    startsAt,
    ...(endsAt ? { endsAt } : {}),
    timezone,
    venueName: values.venueName.trim(),
    venueAddress: values.venueAddress.trim(),
    onlineDetails: values.onlineDetails.trim(),
    hostUid: values.hostUid.trim(),
    bookId: values.bookId.trim(),
    bringNote: values.bringNote.trim(),
    notes: values.notes.trim(),
  }
  const tooLong: Array<[keyof typeof EVENT_LIMITS & keyof EventFields, string]> = [
    ['venueName', 'venue'],
    ['venueAddress', 'address or directions'],
    ['onlineDetails', 'online meeting details'],
    ['bringNote', '“what to bring” note'],
    ['notes', 'notes'],
  ]
  for (const [key, label] of tooLong) {
    if ((fields[key] as string).length > EVENT_LIMITS[key]) throw new Error(`Please shorten the ${label} (up to ${EVENT_LIMITS[key]} characters).`)
  }
  if (fields.hostUid.length > EVENT_LIMITS.hostUid || fields.bookId.length > EVENT_LIMITS.bookId) throw new Error('Please choose the host and book again.')
  return fields
}
