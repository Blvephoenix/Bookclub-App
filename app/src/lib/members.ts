export const PROFILE_LIST_LIMITS = {
  favoriteAuthors: 20,
  favoriteBooks: 20,
  genres: 20,
  hobbies: 30,
} as const

export function parseProfileList(value: string, maxItems: number, maxItemLength = 80): string[] {
  const entries = value
    .split(/[\n,]/)
    .map((entry) => entry.trim())
    .filter(Boolean)

  if (entries.length > maxItems) {
    throw new Error(`Enter no more than ${maxItems} items.`)
  }
  if (entries.some((entry) => entry.length > maxItemLength)) {
    throw new Error(`Each item must be ${maxItemLength} characters or fewer.`)
  }

  return [...new Set(entries)]
}

export function formatProfileList(value: unknown): string {
  if (!Array.isArray(value)) return ''
  return value.filter((entry): entry is string => typeof entry === 'string').join(', ')
}
