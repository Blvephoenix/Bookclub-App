/** clubs/{clubId}/datePolls/{id}: "When can you make it?" Answers refer to dates by position. */
export type DatePoll = { id: string; title: string; options: Date[]; timezone: string; status: 'open' | 'closed'; chosen?: number; createdAt: number }
export type DateAnswer = { uid: string; picks: number[] }

export const DATE_POLL_LIMITS = { minOptions: 2, maxOptions: 8, title: 120 } as const

type TimestampLike = { toDate: () => Date }
const isTimestamp = (value: unknown): value is TimestampLike => typeof value === 'object' && value !== null && typeof (value as TimestampLike).toDate === 'function'

export function datePollFromData(id: string, data: Record<string, unknown>): DatePoll | null {
  if (!Array.isArray(data.options) || data.options.length < DATE_POLL_LIMITS.minOptions || !data.options.every(isTimestamp)) return null
  return {
    id,
    title: typeof data.title === 'string' && data.title ? data.title : 'Our next gathering',
    options: data.options.map((option) => option.toDate()),
    timezone: typeof data.timezone === 'string' && data.timezone ? data.timezone : 'UTC',
    status: data.status === 'closed' ? 'closed' : 'open',
    chosen: typeof data.chosen === 'number' ? data.chosen : undefined,
    createdAt: isTimestamp(data.createdAt) ? data.createdAt.toDate().getTime() : Number.MAX_SAFE_INTEGER,
  }
}

export function dateAnswerFromData(uid: string, data: Record<string, unknown>): DateAnswer {
  return { uid, picks: Array.isArray(data.picks) ? [...new Set(data.picks.filter((pick): pick is number => Number.isInteger(pick)))] : [] }
}

/** Who can make each date, plus which dates suit the most people (none while nobody can make any). */
export function tallyDates(optionCount: number, answers: readonly DateAnswer[]): { people: string[][]; best: number[] } {
  const people = Array.from({ length: optionCount }, (_, index) => answers.filter((answer) => answer.picks.includes(index)).map((answer) => answer.uid))
  const most = Math.max(0, ...people.map((uids) => uids.length))
  return { people, best: most === 0 ? [] : people.flatMap((uids, index) => (uids.length === most ? [index] : [])) }
}

/** Checks the "find a date" form. Throws an Error with a sentence the organizer can act on. */
export function normalizeDatePoll(title: string, starts: readonly string[], parse: (value: string) => Date, now = Date.now()): { title: string; options: Date[] } {
  const name = title.trim()
  if (!name) throw new Error('Please say what the date is for.')
  const filled = [...new Set(starts.filter(Boolean))]
  if (filled.length < DATE_POLL_LIMITS.minOptions) throw new Error('Please offer at least two different dates.')
  const options = filled.map(parse).sort((left, right) => left.getTime() - right.getTime())
  if (options[0].getTime() <= now) throw new Error('One of those dates has already passed.')
  return { title: name.slice(0, DATE_POLL_LIMITS.title), options: options.slice(0, DATE_POLL_LIMITS.maxOptions) }
}
