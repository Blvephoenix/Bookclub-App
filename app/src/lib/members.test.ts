import { describe, expect, it } from 'vitest'
import { formatProfileList, parseProfileList } from './members'
import { daysInBirthdayMonth, isValidBirthday, profileCompleteness } from './members'
import { daysUntilBirthday, formatBirthday } from './club'

describe('member profile list fields', () => {
  it('normalizes comma/newline-separated profile entries', () => {
    expect(parseProfileList(' Ursula Le Guin, Octavia Butler\nUrsula Le Guin ', 5)).toEqual([
      'Ursula Le Guin',
      'Octavia Butler',
    ])
  })

  it('rejects too many or excessively long entries', () => {
    expect(() => parseProfileList('a,b,c', 2)).toThrow(/no more than 2/)
    expect(() => parseProfileList('x'.repeat(81), 2)).toThrow(/80 characters/)
  })

  it('formats only string values from saved profile data', () => {
    expect(formatProfileList(['Fantasy', 3, 'Mystery'])).toBe('Fantasy, Mystery')
    expect(formatProfileList(null)).toBe('')
  })
})

describe('gift profile helpers', () => {
  it('validates birthdays without a year', () => {
    expect(isValidBirthday(2, 29)).toBe(true)
    expect(isValidBirthday(2, 30)).toBe(false)
    expect(isValidBirthday(4, 31)).toBe(false)
    expect(isValidBirthday(13, 1)).toBe(false)
    expect(daysInBirthdayMonth(12)).toBe(31)
  })

  it('formats and counts down to birthdays', () => {
    expect(formatBirthday(12, 5)).toBe('December 5')
    expect(formatBirthday(undefined, 5)).toBe('')
    expect(daysUntilBirthday(12, 20, new Date(2026, 11, 13))).toBe(7)
    expect(daysUntilBirthday(12, 13, new Date(2026, 11, 13))).toBe(0)
    expect(daysUntilBirthday(1, 2, new Date(2026, 11, 13))).toBe(20)
  })

  it('measures how complete a profile is', () => {
    const empty = { about: '', favoriteAuthors: [], favoriteBooks: [], genres: [], hobbies: [], favoriteTreats: [], favoriteDrinks: [], favoriteStores: [], wishlist: [] }
    expect(profileCompleteness(empty)).toEqual({ filled: 0, total: 5 })
    expect(profileCompleteness({ ...empty, about: 'Hi', genres: ['Mystery'], birthdayMonth: 3, wishlist: ['Tea'] })).toEqual({ filled: 4, total: 5 })
  })
})
