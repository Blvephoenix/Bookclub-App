import { describe, expect, it } from 'vitest'
import {
  describeSummary,
  formatAverage,
  normalizeReviewDraft,
  reviewDocId,
  reviewFromData,
  sortReviews,
  summarizeReviews,
  summarizeReviewsByBook,
  type BookReview,
} from './reviews'

const review = (bookId: string, uid: string, rating: number, updatedAtMillis = 0): BookReview => ({ bookId, uid, rating, updatedAtMillis })

describe('reviews', () => {
  it('builds the document id the security rules expect', () => {
    expect(reviewDocId('book1', 'user9')).toBe('book1_user9')
  })

  it('reads stored reviews and drops unusable ones', () => {
    expect(reviewFromData({ bookId: 'b', uid: 'u', rating: 4, text: ' Lovely ', updatedAt: { toMillis: () => 7 } }))
      .toEqual({ bookId: 'b', uid: 'u', rating: 4, text: ' Lovely ', updatedAtMillis: 7 })
    expect(reviewFromData({ bookId: 'b', uid: 'u', rating: 3, updatedAt: null })).toEqual({ bookId: 'b', uid: 'u', rating: 3, text: undefined, updatedAtMillis: 0 })
    expect(reviewFromData({ bookId: 'b', uid: 'u', rating: 6 })).toBeNull()
    expect(reviewFromData({ bookId: 'b', uid: 'u', rating: 2.5 })).toBeNull()
    expect(reviewFromData({ uid: 'u', rating: 2 })).toBeNull()
  })

  it('cleans a draft and never returns an empty text', () => {
    expect(normalizeReviewDraft(5, '  Could not   put it down ')).toEqual({ rating: 5, text: 'Could not put it down' })
    expect(normalizeReviewDraft(3, '   ')).toEqual({ rating: 3 })
    expect('text' in normalizeReviewDraft(3, '')).toBe(false)
  })

  it('rejects a missing rating or a thought that is too long', () => {
    expect(() => normalizeReviewDraft(0, '')).toThrow(/1 to 5/)
    expect(() => normalizeReviewDraft(4, 'x'.repeat(281))).toThrow(/280/)
    expect(normalizeReviewDraft(4, 'x'.repeat(280)).text).toHaveLength(280)
  })

  it('averages ratings', () => {
    expect(summarizeReviews([])).toBeNull()
    expect(summarizeReviews([review('a', '1', 5), review('a', '2', 4)])).toEqual({ average: 4.5, count: 2 })
  })

  it('groups summaries by book', () => {
    const summaries = summarizeReviewsByBook([review('a', '1', 5), review('b', '1', 2), review('a', '2', 3)])
    expect(summaries.get('a')).toEqual({ average: 4, count: 2 })
    expect(summaries.get('b')).toEqual({ average: 2, count: 1 })
    expect(summaries.has('c')).toBe(false)
  })

  it('formats averages for people', () => {
    expect(formatAverage(4)).toBe('4')
    expect(formatAverage(4.333)).toBe('4.3')
    expect(describeSummary({ average: 4.25, count: 1 })).toBe('4.3 out of 5 from 1 member')
    expect(describeSummary({ average: 3, count: 6 })).toBe('3 out of 5 from 6 members')
  })

  it('shows your own review first, then the newest', () => {
    const sorted = sortReviews([review('a', 'x', 3, 10), review('a', 'me', 4, 1), review('a', 'y', 5, 20)], 'me')
    expect(sorted.map((entry) => entry.uid)).toEqual(['me', 'y', 'x'])
  })
})
