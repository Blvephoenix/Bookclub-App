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
