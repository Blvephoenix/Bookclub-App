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

export const GIFT_LIST_LIMITS = {
  favoriteTreats: 20,
  favoriteDrinks: 20,
  favoriteStores: 20,
  wishlist: 30,
  giftAvoid: 20,
} as const

/** Number of days in a month for a birthday without a year (February allows the 29th). */
export function daysInBirthdayMonth(month: number): number {
  if (month === 2) return 29
  return [4, 6, 9, 11].includes(month) ? 30 : 31
}

export function isValidBirthday(month: number, day: number): boolean {
  return Number.isInteger(month) && Number.isInteger(day) && month >= 1 && month <= 12 && day >= 1 && day <= daysInBirthdayMonth(month)
}

type ProfileSignals = {
  about: string
  favoriteAuthors: string[]
  favoriteBooks: string[]
  genres: string[]
  hobbies: string[]
  birthdayMonth?: number
  favoriteTreats: string[]
  favoriteDrinks: string[]
  favoriteStores: string[]
  wishlist: string[]
}

/** How many of the main profile sections a member has filled in, out of `total`. */
export function profileCompleteness(member: ProfileSignals): { filled: number; total: number } {
  const sections = [
    member.about.trim().length > 0,
    member.favoriteAuthors.length + member.favoriteBooks.length + member.genres.length > 0,
    member.hobbies.length > 0,
    Boolean(member.birthdayMonth),
    member.favoriteTreats.length + member.favoriteDrinks.length + member.favoriteStores.length + member.wishlist.length > 0,
  ]
  return { filled: sections.filter(Boolean).length, total: sections.length }
}
