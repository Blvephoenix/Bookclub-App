/** Pure helpers for "Vote on our next read" polls. No Firebase imports. */

export type PollStatus = 'open' | 'closed'

export type Poll = {
  id: string
  title: string
  bookIds: string[]
  status: PollStatus
  createdBy: string
  winnerBookId?: string
  createdAtMillis: number
}

/** One member's vote: the vote document id is the member's uid. */
export type PollVote = { uid: string; bookId: string }

export type PollTallyRow = {
  bookId: string
  votes: number
  /** Whole-number share of all counted votes (0 when nobody has voted). */
  percent: number
  /** True for the book (or tied books) with the most votes, when at least one vote exists. */
  leading: boolean
}

export const POLL_LIMITS = { title: 120, minBooks: 2, maxBooks: 8 } as const
export const DEFAULT_POLL_TITLE = 'What should we read next?'

/** Counts votes per book, in the poll's own book order. Votes for books outside the poll are ignored. */
export function tallyPoll(bookIds: string[], votes: PollVote[]): PollTallyRow[] {
  const counts = new Map<string, number>(bookIds.map((bookId) => [bookId, 0]))
  votes.forEach((vote) => {
    const current = counts.get(vote.bookId)
    if (current !== undefined) counts.set(vote.bookId, current + 1)
  })
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0)
  const top = Math.max(0, ...counts.values())
  return bookIds.map((bookId) => {
    const count = counts.get(bookId) ?? 0
    return {
      bookId,
      votes: count,
      percent: total === 0 ? 0 : Math.round((count / total) * 100),
      leading: top > 0 && count === top,
    }
  })
}

export function totalVotes(rows: PollTallyRow[]): number {
  return rows.reduce((sum, row) => sum + row.votes, 0)
}

/**
 * The winning book: most votes first, ties broken by title (A–Z), then by the
 * poll's own order. Returns null when nobody voted.
 */
export function pickWinner(bookIds: string[], votes: PollVote[], titles: Record<string, string> = {}): string | null {
  const rows = tallyPoll(bookIds, votes)
  if (totalVotes(rows) === 0) return null
  const ranked = [...rows].sort((left, right) => right.votes - left.votes
    || (titles[left.bookId] ?? '').localeCompare(titles[right.bookId] ?? '')
    || bookIds.indexOf(left.bookId) - bookIds.indexOf(right.bookId))
  return ranked[0]?.bookId ?? null
}

/** A short sentence about who is ahead, for display above the bars. */
export function describeLeader(rows: PollTallyRow[], titles: Record<string, string>): string {
  const total = totalVotes(rows)
  if (total === 0) return 'No votes yet — be the first.'
  const leaders = rows.filter((row) => row.leading)
  const names = leaders.map((row) => `“${titles[row.bookId] ?? 'A book'}”`)
  const voteWord = total === 1 ? '1 vote so far' : `${total} votes so far`
  if (leaders.length === 1) return `${names[0]} is in the lead · ${voteWord}`
  if (leaders.length === 2) return `${names[0]} and ${names[1]} are tied · ${voteWord}`
  return `It’s a ${leaders.length}-way tie · ${voteWord}`
}

/** Checks a new poll before it is saved. Returns the cleaned values or throws a friendly Error. */
export function normalizePollDraft(title: string, bookIds: string[]): { title: string; bookIds: string[] } {
  const cleanTitle = title.trim().replace(/\s+/g, ' ')
  if (!cleanTitle) throw new Error('Give the vote a title.')
  if (cleanTitle.length > POLL_LIMITS.title) throw new Error(`The title must be ${POLL_LIMITS.title} characters or fewer.`)
  const unique = [...new Set(bookIds.filter(Boolean))]
  if (unique.length < POLL_LIMITS.minBooks) throw new Error('Choose at least 2 books to vote on.')
  if (unique.length > POLL_LIMITS.maxBooks) throw new Error(`Choose no more than ${POLL_LIMITS.maxBooks} books.`)
  return { title: cleanTitle, bookIds: unique }
}

/** Open polls first, then newest first. */
export function sortPolls(polls: Poll[]): Poll[] {
  return [...polls].sort((left, right) => Number(right.status === 'open') - Number(left.status === 'open')
    || right.createdAtMillis - left.createdAtMillis)
}
