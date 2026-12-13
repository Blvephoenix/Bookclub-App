import { describe, expect, it } from 'vitest'
import { buildYearReview } from './yearReview'

const books = [
  { id: 'a', title: 'Alpha', authors: ['A'], pageCount: 300, categories: ['Mystery', 'Fiction'] },
  { id: 'b', title: 'Beta', authors: ['B'], pageCount: 200, categories: ['Mystery'] },
  { id: 'c', title: 'Gamma', authors: ['C'] },
]

describe('year in review', () => {
  it('summarizes one year of club activity', () => {
    const review = buildYearReview(2026, {
      books,
      entries: [
        { bookId: 'b', readAt: new Date(Date.UTC(2026, 5, 1, 12)) },
        { bookId: 'a', readAt: new Date(Date.UTC(2026, 0, 1, 12)) },
        { bookId: 'a', readAt: new Date(Date.UTC(2026, 1, 1, 12)) },
        { bookId: 'c', readAt: new Date(Date.UTC(2025, 11, 1, 12)) },
        { bookId: 'missing', readAt: new Date(Date.UTC(2026, 2, 1, 12)) },
      ],
      ratings: [{ bookId: 'a', rating: 4 }, { bookId: 'a', rating: 5 }, { bookId: 'b', rating: 5 }, { bookId: 'c', rating: 5 }],
      events: [
        { startsAt: new Date(2026, 1, 10), status: 'scheduled', hostUid: 'u1' },
        { startsAt: new Date(2026, 3, 10), status: 'scheduled', hostUid: 'u1' },
        { startsAt: new Date(2026, 4, 10), status: 'cancelled', hostUid: 'u2' },
        { startsAt: new Date(2026, 11, 30), status: 'scheduled', hostUid: 'u2' },
      ],
      ideas: [
        { recommendedBy: 'u2', createdAt: new Date(2026, 2, 1) },
        { recommendedBy: 'u2', createdAt: new Date(2026, 3, 1) },
        { recommendedBy: 'u1', createdAt: new Date(2026, 3, 1) },
        { recommendedBy: 'u1', createdAt: new Date(2025, 3, 1) },
      ],
    }, new Date(2026, 11, 13))

    expect(review.booksRead.map((book) => book.id)).toEqual(['a', 'b'])
    expect(review.pagesRead).toBe(500)
    expect(review.topRated).toMatchObject({ book: { id: 'b' }, average: 5, count: 1 })
    expect(review.gatherings).toBe(2)
    expect(review.topGenres).toEqual(['Mystery', 'Fiction'])
    expect(review.topSuggester).toEqual({ uid: 'u2', count: 2 })
    expect(review.topHost).toEqual({ uid: 'u1', count: 2 })
    expect(review.ideasShared).toBe(3)
  })

  it('handles an empty year', () => {
    const review = buildYearReview(2024, { books, entries: [], ratings: [], events: [], ideas: [] })
    expect(review).toMatchObject({ booksRead: [], pagesRead: 0, topRated: null, gatherings: 0, topSuggester: null, topHost: null })
  })
})
