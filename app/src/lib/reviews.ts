/** Pure helpers for member ratings and one-line reviews. No Firebase imports. */

export type BookReview = {
  bookId: string
  uid: string
  /** Whole number 1–5. */
  rating: number
  text?: string
  updatedAtMillis: number
}

export type ReviewSummary = { average: number; count: number }

export const REVIEW_TEXT_LIMIT = 280

/** Review documents are keyed so each member has exactly one per book. */
export function reviewDocId(bookId: string, uid: string): string {
  return `${bookId}_${uid}`
}

export function isValidRating(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5
}

/** Reads a review from stored data, or null when it is not usable. */
export function reviewFromData(data: Record<string, unknown>): BookReview | null {
  if (typeof data.bookId !== 'string' || !data.bookId || typeof data.uid !== 'string' || !data.uid) return null
  if (!isValidRating(data.rating)) return null
  const updatedAt = data.updatedAt as { toMillis?: () => number } | null | undefined
  return {
    bookId: data.bookId,
    uid: data.uid,
    rating: data.rating,
    text: typeof data.text === 'string' && data.text.trim() ? data.text : undefined,
    updatedAtMillis: typeof updatedAt?.toMillis === 'function' ? updatedAt.toMillis() : 0,
  }
}

/** Checks what a member typed. Returns the cleaned values or throws a friendly Error. */
export function normalizeReviewDraft(rating: number, text: string): { rating: number; text?: string } {
  if (!isValidRating(rating)) throw new Error('Choose a rating from 1 to 5 stars.')
  const clean = text.trim().replace(/\s+/g, ' ')
  if (clean.length > REVIEW_TEXT_LIMIT) throw new Error(`Keep your thought to ${REVIEW_TEXT_LIMIT} characters or fewer.`)
  return clean ? { rating, text: clean } : { rating }
}

export function summarizeReviews(reviews: BookReview[]): ReviewSummary | null {
  if (reviews.length === 0) return null
  const total = reviews.reduce((sum, review) => sum + review.rating, 0)
  return { average: total / reviews.length, count: reviews.length }
}

/** Average and count for every book that has at least one review. */
export function summarizeReviewsByBook(reviews: BookReview[]): Map<string, ReviewSummary> {
  const grouped = new Map<string, BookReview[]>()
  reviews.forEach((review) => {
    const list = grouped.get(review.bookId)
    if (list) list.push(review)
    else grouped.set(review.bookId, [review])
  })
  const summaries = new Map<string, ReviewSummary>()
  grouped.forEach((list, bookId) => {
    const summary = summarizeReviews(list)
    if (summary) summaries.set(bookId, summary)
  })
  return summaries
}

/** "4.3" / "4" — one decimal place, without a trailing ".0". */
export function formatAverage(average: number): string {
  return (Math.round(average * 10) / 10).toFixed(1).replace(/\.0$/, '')
}

/** "4.3 out of 5 from 6 members" */
export function describeSummary(summary: ReviewSummary): string {
  return `${formatAverage(summary.average)} out of 5 from ${summary.count} ${summary.count === 1 ? 'member' : 'members'}`
}

/** The signed-in member's review first, then the most recently updated. */
export function sortReviews(reviews: BookReview[], currentUid: string): BookReview[] {
  return [...reviews].sort((left, right) => Number(right.uid === currentUid) - Number(left.uid === currentUid)
    || right.updatedAtMillis - left.updatedAtMillis)
}
