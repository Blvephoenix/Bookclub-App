import { describe, expect, it } from 'vitest'
import { formatProfileList, parseProfileList } from './members'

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
