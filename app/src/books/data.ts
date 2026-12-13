import { useEffect, useState } from 'react'
import { addDoc, collection, deleteField, onSnapshot, query, serverTimestamp, where, type Timestamp } from 'firebase/firestore'
import type { FirebaseServices } from '../lib/firebase/client'
import type { ClubContext } from '../lib/club'
import {
  bookCreatePayload,
  emptyBookForm,
  findPossibleDuplicates,
  findReusableBook,
  normalizeBookForm,
  type BookFormValues,
  type BookMetadata,
  type ClubBook,
} from '../lib/books'
import { reviewFromData, type BookReview } from '../lib/reviews'
import type { Poll, PollVote } from '../lib/polls'

/** Props every Books page receives from the app shell. */
export type BooksPageProps = { services: FirebaseServices; club: ClubContext; currentUid: string }

export type ReadingEntry = {
  id: string
  bookId: string
  readAt?: Timestamp
  discussionEventId?: string
  clubRating?: number
  clubNotes?: string
  addedBy: string
}

export type RecommendationStatus = 'suggested' | 'shortlisted' | 'chosen' | 'read' | 'passed'
export type Recommendation = {
  id: string
  bookId: string
  recommendedBy: string
  note?: string
  status: RecommendationStatus
}

export const recommendationStatuses: RecommendationStatus[] = ['suggested', 'shortlisted', 'chosen', 'read', 'passed']
export const recommendationLabels: Record<RecommendationStatus, string> = {
  suggested: 'Suggested',
  shortlisted: 'On the shortlist',
  chosen: 'Chosen',
  read: 'We read it',
  passed: 'Not for now',
}

export type EventSummary = { id: string; title: string; startsAt: Timestamp; timezone: string }

/** A live list from Firestore: `items` is null while loading. */
export type LiveList<Item> = { items: Item[] | null; error: string | null }

function useLiveCollection<Item>(
  services: FirebaseServices,
  path: string[] | null,
  parse: (id: string, data: Record<string, unknown>) => Item | null,
  errorMessage: string,
  filter?: { field: string; value: string },
): LiveList<Item> {
  const [state, setState] = useState<LiveList<Item> & { key: string }>({ items: null, error: null, key: '' })
  const key = path ? `${path.join('/')}?${filter ? `${filter.field}=${filter.value}` : ''}` : ''
  const filterField = filter?.field
  const filterValue = filter?.value

  useEffect(() => {
    if (!key) return
    const [first, ...rest] = key.split('?')[0].split('/')
    const base = collection(services.firestore, first, ...rest)
    const source = filterField && filterValue !== undefined ? query(base, where(filterField, '==', filterValue)) : base
    return onSnapshot(source, (snapshot) => {
      const items: Item[] = []
      snapshot.docs.forEach((entry) => {
        const item = parse(entry.id, entry.data())
        if (item !== null) items.push(item)
      })
      setState({ items, error: null, key })
    }, () => setState({ items: [], error: errorMessage, key }))
    // `parse` and `errorMessage` are module-level constants at every call site, so they never retrigger this.
  }, [key, filterField, filterValue, services.firestore, parse, errorMessage])

  // Results that belong to an earlier path (e.g. a different club) are never shown.
  return state.key === key ? { items: state.items, error: state.error } : { items: null, error: null }
}

const parseBook = (id: string, data: Record<string, unknown>): ClubBook | null => {
  if (typeof data.title !== 'string') return null
  return {
    ...(data as unknown as ClubBook),
    id,
    authors: Array.isArray(data.authors) ? data.authors.filter((author): author is string => typeof author === 'string') : [],
  }
}

export function useClubBooks(services: FirebaseServices, clubId: string): { books: ClubBook[] | null; error: string | null } {
  const { items, error } = useLiveCollection(services, ['clubs', clubId, 'books'], parseBook, 'We couldn’t load your club’s books. Check your connection and try again.')
  return { books: items, error }
}

const parseEntry = (id: string, data: Record<string, unknown>): ReadingEntry | null => (
  typeof data.bookId === 'string' ? { ...(data as unknown as ReadingEntry), id } : null
)

export function useReadingHistory(services: FirebaseServices, clubId: string): LiveList<ReadingEntry> {
  return useLiveCollection(services, ['clubs', clubId, 'readingHistory'], parseEntry, 'We couldn’t load the books your club has read.')
}

const parseRecommendation = (id: string, data: Record<string, unknown>): Recommendation | null => {
  if (typeof data.bookId !== 'string') return null
  const status = recommendationStatuses.includes(data.status as RecommendationStatus) ? data.status as RecommendationStatus : 'suggested'
  return {
    id,
    bookId: data.bookId,
    recommendedBy: typeof data.recommendedBy === 'string' ? data.recommendedBy : '',
    note: typeof data.note === 'string' && data.note ? data.note : undefined,
    status,
  }
}

export function useRecommendations(services: FirebaseServices, clubId: string): LiveList<Recommendation> {
  return useLiveCollection(services, ['clubs', clubId, 'recommendations'], parseRecommendation, 'We couldn’t load your club’s book ideas.')
}

const parseReview = (_id: string, data: Record<string, unknown>): BookReview | null => reviewFromData(data)

/** Every review in the club, or only one book's reviews when `bookId` is given. */
export function useClubReviews(services: FirebaseServices, clubId: string, bookId?: string): LiveList<BookReview> {
  return useLiveCollection(
    services,
    ['clubs', clubId, 'reviews'],
    parseReview,
    'We couldn’t load member ratings.',
    bookId ? { field: 'bookId', value: bookId } : undefined,
  )
}

const parsePoll = (id: string, data: Record<string, unknown>): Poll | null => {
  if (typeof data.title !== 'string' || !Array.isArray(data.bookIds)) return null
  const createdAt = data.createdAt as { toMillis?: () => number } | null | undefined
  return {
    id,
    title: data.title,
    bookIds: data.bookIds.filter((bookId): bookId is string => typeof bookId === 'string'),
    status: data.status === 'closed' ? 'closed' : 'open',
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
    winnerBookId: typeof data.winnerBookId === 'string' && data.winnerBookId ? data.winnerBookId : undefined,
    // A poll that was just created has no server time yet; treat it as the newest.
    createdAtMillis: typeof createdAt?.toMillis === 'function' ? createdAt.toMillis() : Number.MAX_SAFE_INTEGER,
  }
}

export function usePolls(services: FirebaseServices, clubId: string): LiveList<Poll> {
  return useLiveCollection(services, ['clubs', clubId, 'polls'], parsePoll, 'We couldn’t load your club’s votes.')
}

const parseVote = (id: string, data: Record<string, unknown>): PollVote | null => (
  typeof data.bookId === 'string' ? { uid: id, bookId: data.bookId } : null
)

export function usePollVotes(services: FirebaseServices, clubId: string, pollId: string): LiveList<PollVote> {
  return useLiveCollection(services, ['clubs', clubId, 'polls', pollId, 'votes'], parseVote, 'We couldn’t load the votes.')
}

const parseEvent = (id: string, data: Record<string, unknown>): EventSummary | null => {
  const startsAt = data.startsAt as Timestamp | undefined
  if (typeof data.title !== 'string' || typeof startsAt?.toMillis !== 'function') return null
  return { id, title: data.title, startsAt, timezone: typeof data.timezone === 'string' ? data.timezone : 'UTC' }
}

export function useClubEvents(services: FirebaseServices, clubId: string): EventSummary[] {
  const { items } = useLiveCollection(services, ['clubs', clubId, 'events'], parseEvent, '')
  return [...(items ?? [])].sort((left, right) => left.startsAt.toMillis() - right.startsAt.toMillis())
}

/** What the person picked in the "Find a book" box. */
export type BookChoice =
  | { kind: 'none' }
  | { kind: 'saved'; bookId: string }
  | { kind: 'new'; draft: BookFormValues; fromWeb: boolean; allowDuplicate: boolean }

export const noBookChoice: BookChoice = { kind: 'none' }

export function manualBookChoice(title = ''): BookChoice {
  return { kind: 'new', draft: { ...emptyBookForm(), title }, fromWeb: false, allowDuplicate: false }
}

/**
 * Turns the person's choice into a saved club book id. A book that matches one
 * the club already has (same ISBN or same online edition) is reused rather
 * than saved twice.
 */
export async function resolveBookChoice(
  services: FirebaseServices,
  clubId: string,
  currentUid: string,
  books: ClubBook[],
  choice: BookChoice,
): Promise<string> {
  if (choice.kind === 'saved') return choice.bookId
  if (choice.kind === 'none') throw new Error('Choose a book first — search for it, or add it yourself.')
  const details = normalizeBookForm(choice.draft)
  const reusable = findReusableBook(books, details)
  if (reusable) return reusable.id
  if (findPossibleDuplicates(books, details).length > 0 && !choice.allowDuplicate) {
    throw new Error('Your club already has a book with this title and author. Pick it from the search, or tick the box to say this one is different.')
  }
  const created = await addDoc(collection(services.firestore, 'clubs', clubId, 'books'), {
    ...bookCreatePayload(details),
    createdBy: currentUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return created.id
}

/** Update payload for an existing book: emptied optional fields are removed rather than stored blank. */
export function bookUpdatePayload(details: BookMetadata) {
  return {
    ...details,
    subtitle: details.subtitle ?? deleteField(),
    publisher: details.publisher ?? deleteField(),
    publishedDate: details.publishedDate ?? deleteField(),
    description: details.description ?? deleteField(),
    isbn10: details.isbn10 ?? deleteField(),
    isbn13: details.isbn13 ?? deleteField(),
    pageCount: details.pageCount ?? deleteField(),
    categories: details.categories?.length ? details.categories : deleteField(),
    language: details.language ?? deleteField(),
    coverURL: details.coverURL ?? deleteField(),
    providerWorkId: details.providerWorkId ?? deleteField(),
    providerEditionId: details.providerEditionId ?? deleteField(),
    updatedAt: serverTimestamp(),
  }
}

/** Becomes true after `ms`, so a page can stop showing "Loading…" for something that never arrives. */
export function useTimedOut(ms: number): boolean {
  const [timedOut, setTimedOut] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setTimedOut(true), ms)
    return () => window.clearTimeout(timer)
  }, [ms])
  return timedOut
}
