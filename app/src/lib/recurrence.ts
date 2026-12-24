/**
 * Repeating gatherings. Works on the wall-clock text the date inputs hold
 * ("2027-01-10T15:00"), so a 3:00 PM meeting stays at 3:00 PM when the clocks
 * change. Each date becomes its own gathering that can be edited on its own.
 */
export type Repeat = 'none' | 'weekly' | 'biweekly' | 'monthlyWeekday' | 'monthlyDate'

export const REPEAT_LIMITS = { min: 2, max: 12 } as const

const DAY_MS = 86_400_000
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const pad = (value: number) => String(value).padStart(2, '0')

type Parts = { year: number; month: number; day: number; time: string }

function split(value: string): Parts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})$/.exec(value)
  if (!match) return null
  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])]
  const date = new Date(Date.UTC(year, month, day))
  return date.getUTCMonth() === month && date.getUTCDate() === day ? { year, month, day, time: match[4] } : null
}

function join(date: Date, time: string): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${time}`
}

function ordinal(value: number): string {
  const tens = value % 100
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][value % 10] ?? 'th'
  return `${value}${suffix}`
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
}

/** The choices for a start date, in words, e.g. "Every month on the 2nd Sunday". */
export function repeatOptions(start: string): Array<{ value: Repeat; label: string }> {
  const parts = split(start)
  const options: Array<{ value: Repeat; label: string }> = [{ value: 'none', label: 'Doesn’t repeat' }]
  if (!parts) return options
  const weekday = WEEKDAYS[new Date(Date.UTC(parts.year, parts.month, parts.day)).getUTCDay()]
  const week = Math.ceil(parts.day / 7)
  return [
    ...options,
    { value: 'weekly', label: `Every week on ${weekday}` },
    { value: 'biweekly', label: `Every other ${weekday}` },
    { value: 'monthlyWeekday', label: `Every month on the ${week === 5 ? 'last' : ordinal(week)} ${weekday}` },
    { value: 'monthlyDate', label: `Every month on the ${ordinal(parts.day)}${parts.day > 28 ? ' (or the last day)' : ''}` },
  ]
}

/** All the start times, the first one included. */
export function repeatStarts(start: string, repeat: Repeat, count: number): string[] {
  const parts = split(start)
  if (!parts || repeat === 'none') return [start]
  const total = Math.min(Math.max(Math.floor(count) || REPEAT_LIMITS.min, REPEAT_LIMITS.min), REPEAT_LIMITS.max)
  const first = Date.UTC(parts.year, parts.month, parts.day)
  const weekday = new Date(first).getUTCDay()
  const week = Math.ceil(parts.day / 7)
  return Array.from({ length: total }, (_, index) => {
    if (repeat === 'weekly' || repeat === 'biweekly') return join(new Date(first + index * (repeat === 'weekly' ? 7 : 14) * DAY_MS), parts.time)
    const year = parts.year + Math.floor((parts.month + index) / 12)
    const month = (parts.month + index) % 12
    const last = daysInMonth(year, month)
    if (repeat === 'monthlyDate') return join(new Date(Date.UTC(year, month, Math.min(parts.day, last))), parts.time)
    const firstMatch = 1 + (weekday - new Date(Date.UTC(year, month, 1)).getUTCDay() + 7) % 7
    const lastMatch = firstMatch + Math.floor((last - firstMatch) / 7) * 7
    return join(new Date(Date.UTC(year, month, week === 5 ? lastMatch : firstMatch + (week - 1) * 7)), parts.time)
  })
}

/** Moves an end time by the same number of days its start moved. */
export function shiftEnd(end: string, firstStart: string, start: string): string {
  const [endParts, from, to] = [split(end), split(firstStart), split(start)]
  if (!endParts || !from || !to) return end
  const days = (Date.UTC(to.year, to.month, to.day) - Date.UTC(from.year, from.month, from.day)) / DAY_MS
  return join(new Date(Date.UTC(endParts.year, endParts.month, endParts.day) + days * DAY_MS), endParts.time)
}
