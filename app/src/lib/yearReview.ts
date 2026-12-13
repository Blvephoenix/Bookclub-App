/** Pure maths behind the "Year in review" page, kept separate so it can be tested. */

export type ReviewBook = { id: string; title: string; authors: string[]; pageCount?: number; categories?: string[]; coverURL?: string }
export type ReviewEntry = { bookId: string; readAt?: Date }
export type ReviewRating = { bookId: string; rating: number }
export type ReviewEvent = { startsAt: Date; status: string; hostUid?: string }
export type ReviewIdea = { recommendedBy: string; createdAt?: Date }

export type YearReview = {
  year: number
  booksRead: ReviewBook[]
  pagesRead: number
  topRated: { book: ReviewBook; average: number; count: number } | null
  gatherings: number
  topGenres: string[]
  /** uid of the member who suggested the most books, with the count. */
  topSuggester: { uid: string; count: number } | null
  /** uid of the member who hosted most often, with the count. */
  topHost: { uid: string; count: number } | null
  ideasShared: number
}

function topOf(counts: Map<string, number>): { uid: string; count: number } | null {
  let best: { uid: string; count: number } | null = null
  for (const [uid, count] of counts) {
    if (!best || count > best.count || (count === best.count && uid < best.uid)) best = { uid, count }
  }
  return best
}

export function buildYearReview(
  year: number,
  data: { books: ReviewBook[]; entries: ReviewEntry[]; ratings: ReviewRating[]; events: ReviewEvent[]; ideas: ReviewIdea[] },
  now = new Date(),
): YearReview {
  const bookById = new Map(data.books.map((book) => [book.id, book]))
  const seen = new Set<string>()
  const booksRead: ReviewBook[] = []
  for (const entry of [...data.entries].sort((a, b) => (a.readAt?.getTime() ?? 0) - (b.readAt?.getTime() ?? 0))) {
    // Reading months are stored at noon UTC on the 1st, so read the year in UTC.
    if (!entry.readAt || entry.readAt.getUTCFullYear() !== year) continue
    const book = bookById.get(entry.bookId)
    if (!book || seen.has(book.id)) continue
    seen.add(book.id)
    booksRead.push(book)
  }

  const ratingTotals = new Map<string, { sum: number; count: number }>()
  for (const rating of data.ratings) {
    if (!seen.has(rating.bookId) || !(rating.rating >= 1 && rating.rating <= 5)) continue
    const total = ratingTotals.get(rating.bookId) ?? { sum: 0, count: 0 }
    total.sum += rating.rating
    total.count += 1
    ratingTotals.set(rating.bookId, total)
  }
  let topRated: YearReview['topRated'] = null
  for (const book of booksRead) {
    const total = ratingTotals.get(book.id)
    if (!total) continue
    const average = total.sum / total.count
    if (!topRated || average > topRated.average || (average === topRated.average && total.count > topRated.count)) {
      topRated = { book, average, count: total.count }
    }
  }

  const genreCounts = new Map<string, number>()
  for (const book of booksRead) {
    for (const category of book.categories ?? []) genreCounts.set(category, (genreCounts.get(category) ?? 0) + 1)
  }
  const topGenres = [...genreCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([genre]) => genre)

  const heldEvents = data.events.filter((event) => event.status !== 'cancelled' && event.startsAt.getFullYear() === year && event.startsAt <= now)
  const hostCounts = new Map<string, number>()
  for (const event of heldEvents) {
    if (event.hostUid && event.hostUid !== 'former-member') hostCounts.set(event.hostUid, (hostCounts.get(event.hostUid) ?? 0) + 1)
  }

  const yearIdeas = data.ideas.filter((idea) => idea.createdAt?.getFullYear() === year)
  const ideaCounts = new Map<string, number>()
  for (const idea of yearIdeas) {
    if (idea.recommendedBy !== 'former-member') ideaCounts.set(idea.recommendedBy, (ideaCounts.get(idea.recommendedBy) ?? 0) + 1)
  }

  return {
    year,
    booksRead,
    pagesRead: booksRead.reduce((sum, book) => sum + (book.pageCount ?? 0), 0),
    topRated,
    gatherings: heldEvents.length,
    topGenres,
    topSuggester: topOf(ideaCounts),
    topHost: topOf(hostCounts),
    ideasShared: yearIdeas.length,
  }
}
