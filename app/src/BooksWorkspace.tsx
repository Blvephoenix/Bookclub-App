import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { addDoc, collection, deleteDoc, deleteField, doc, onSnapshot, serverTimestamp, Timestamp, updateDoc, where, query } from 'firebase/firestore'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { FirebaseServices } from './lib/firebase/client'
import { createGoogleBooksLookup, type BookLookupResult } from './lib/bookLookup'
import {
  bookCreatePayload,
  bookFormFromBook,
  describeBook,
  emptyBookForm,
  findPossibleDuplicates,
  findReusableBook,
  formatReadMonth,
  matchesBookQuery,
  normalizeBookForm,
  readMonthToDate,
  dateToReadMonth,
  type BookFormValues,
  type BookMetadata,
  type ClubBook,
} from './lib/books'
import { formatEventDatePart } from './lib/events'

type BookClub = { clubId: string; clubName: string; role: 'owner' | 'admin' | 'member' }
type ReadingEntry = {
  id: string
  bookId: string
  readAt?: Timestamp
  discussionEventId?: string
  clubRating?: number
  clubNotes?: string
  addedBy: string
}
type RecommendationStatus = 'suggested' | 'shortlisted' | 'chosen' | 'read' | 'passed'
type Recommendation = {
  id: string
  bookId: string
  recommendedBy: string
  note?: string
  status: RecommendationStatus
}
type EventSummary = { id: string; title: string; startsAt: Timestamp; timezone: string }

const recommendationStatuses: RecommendationStatus[] = ['suggested', 'shortlisted', 'chosen', 'read', 'passed']
const recommendationLabels: Record<RecommendationStatus, string> = {
  suggested: 'Suggested',
  shortlisted: 'Shortlisted',
  chosen: 'Chosen',
  read: 'Read',
  passed: 'Passed',
}

// Online lookup stays disabled unless a Google Books key is deliberately provided.
// Manual entry and the club catalog work with no network at all.
const googleBooksLookup = createGoogleBooksLookup({
  apiKey: import.meta.env.VITE_GOOGLE_BOOKS_API_KEY,
})

function lookupPreview(result: BookLookupResult): BookMetadata {
  try {
    return normalizeBookForm(result.form)
  } catch {
    return {
      title: result.form.title || 'Untitled book',
      authors: [result.form.authors || 'Unknown author'],
      provider: 'googleBooks',
      coverURL: result.form.coverURL || undefined,
    }
  }
}


function useClubBooks(services: FirebaseServices, clubId: string) {
  const [books, setBooks] = useState<ClubBook[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    return onSnapshot(collection(services.firestore, 'clubs', clubId, 'books'), (snapshot) => {
      setBooks(snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }) as ClubBook))
      setError(null)
    }, () => {
      setBooks([])
      setError('Could not load this club’s saved books.')
    })
  }, [clubId, services.firestore])

  return { books, error }
}

function useClubMembers(services: FirebaseServices, clubId: string) {
  const [members, setMembers] = useState<Record<string, string>>({})

  useEffect(() => {
    const membersQuery = query(collection(services.firestore, 'clubs', clubId, 'members'), where('status', '==', 'active'))
    return onSnapshot(membersQuery, (snapshot) => {
      const next: Record<string, string> = {}
      snapshot.docs.forEach((entry) => {
        const data = entry.data()
        next[entry.id] = typeof data.displayName === 'string' && data.displayName ? data.displayName : 'Club member'
      })
      setMembers(next)
    }, () => setMembers({}))
  }, [clubId, services.firestore])

  return members
}

function useClubEvents(services: FirebaseServices, clubId: string) {
  const [events, setEvents] = useState<EventSummary[]>([])

  useEffect(() => {
    return onSnapshot(collection(services.firestore, 'clubs', clubId, 'events'), (snapshot) => {
      setEvents(snapshot.docs
        .map((entry) => ({ id: entry.id, ...entry.data() }) as EventSummary)
        .sort((a, b) => a.startsAt.toMillis() - b.startsAt.toMillis()))
    }, () => setEvents([]))
  }, [clubId, services.firestore])

  return events
}

function sortedBooks(books: ClubBook[]): ClubBook[] {
  return [...books].sort((a, b) => a.title.localeCompare(b.title))
}

function BookThumb({ book }: { book: BookMetadata }) {
  if (book.coverURL) {
    return <img className="book-thumb" src={book.coverURL} alt={`Cover of ${book.title}`} loading="lazy" referrerPolicy="no-referrer" />
  }
  const initials = book.title.split(/\s+/).filter(Boolean).slice(0, 3).map((word) => word.charAt(0).toUpperCase()).join('')
  return <div className="mini-cover cover-green" aria-hidden="true">{initials || 'BK'}</div>
}

function BookSummary({ book }: { book: BookMetadata }) {
  return (
    <div className="book-summary">
      <strong>{book.title}</strong>
      <span>{describeBook(book)}</span>
    </div>
  )
}

function BookSelector({
  idPrefix,
  books,
  selectedBookId,
  onSelectBook,
  manualMode,
  onManualModeChange,
  draft,
  onDraftChange,
  excludeBookId,
  allowDuplicate,
  onAllowDuplicateChange,
}: {
  idPrefix: string
  books: ClubBook[]
  selectedBookId: string
  onSelectBook: (bookId: string) => void
  manualMode: boolean
  onManualModeChange: (manual: boolean) => void
  draft: BookFormValues
  onDraftChange: (values: BookFormValues) => void
  excludeBookId?: string
  allowDuplicate: boolean
  onAllowDuplicateChange: (allowed: boolean) => void
}) {
  const [search, setSearch] = useState('')
  const [lookupOpen, setLookupOpen] = useState(false)
  const [lookupQuery, setLookupQuery] = useState('')
  const [lookupResults, setLookupResults] = useState<BookLookupResult[]>([])
  const [lookupBusy, setLookupBusy] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [lookupNotice, setLookupNotice] = useState('')
  const lookupAbort = useRef<AbortController | null>(null)
  const selectedBook = books.find((book) => book.id === selectedBookId)
  const results = useMemo(() => {
    const matching = sortedBooks(books).filter((book) => matchesBookQuery(book, search))
    return search.trim() ? matching.slice(0, 8) : matching.slice(0, 5)
  }, [books, search])

  let preview: BookMetadata | null = null
  try {
    preview = normalizeBookForm(draft)
  } catch {
    preview = null
  }
  const reusable = preview ? findReusableBook(books, preview) : null
  const possibleDuplicates = preview ? findPossibleDuplicates(books, preview, excludeBookId) : []

  function updateField(field: keyof BookFormValues, value: string) {
    onDraftChange({ ...draft, [field]: value })
  }

  useEffect(() => () => lookupAbort.current?.abort(), [])

  async function runLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!googleBooksLookup.isConfigured) return
    const query = lookupQuery.trim()
    if (query.length < 2) {
      setLookupError('Enter at least two characters to search online.')
      return
    }
    lookupAbort.current?.abort()
    const controller = new AbortController()
    lookupAbort.current = controller
    setLookupBusy(true)
    setLookupError(null)
    setLookupResults([])
    try {
      const results = await googleBooksLookup.search(query, controller.signal)
      if (controller.signal.aborted) return
      setLookupResults(results)
      if (results.length === 0) setLookupError('No online match was found. Add the book manually instead.')
    } catch {
      if (controller.signal.aborted) return
      setLookupError('Online lookup is unavailable right now. Add the book manually instead.')
    } finally {
      if (!controller.signal.aborted) setLookupBusy(false)
    }
  }

  function chooseLookupResult(result: BookLookupResult) {
    onDraftChange(result.form)
    setLookupNotice(`Imported from Google Books for “${result.form.title}”. Review the details before saving.`)
    onManualModeChange(true)
    setLookupOpen(false)
    setLookupResults([])
    setLookupError(null)
  }

  return (
    <fieldset className="book-selector">
      <legend>Book</legend>
      {!manualMode && !selectedBook && (
        <>
          <label htmlFor={`${idPrefix}-book-search`}>Find a saved book</label>
          <input
            id={`${idPrefix}-book-search`}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search this club’s catalog by title, author, or ISBN"
          />
          <p className="field-help">
            {googleBooksLookup.isConfigured
              ? 'The club’s saved catalog is always checked first. You can also look up a book online; review imported details before saving.'
              : 'The club’s saved catalog is always checked first. Online lookup is not configured; manual entry works without a network.'}
          </p>
          <div className="book-results" aria-label="Saved club books">
            {results.length === 0 ? (
              <p className="empty-hint">No saved book matches yet. Add it manually below.</p>
            ) : results.map((book) => (
              <button
                className="book-result"
                key={book.id}
                type="button"
                onClick={() => {
                  onSelectBook(book.id)
                  onManualModeChange(false)
                }}
              >
                <BookThumb book={book} />
                <BookSummary book={book} />
                <span aria-hidden="true">Choose →</span>
              </button>
            ))}
          </div>

          {googleBooksLookup.isConfigured && (
            <div className="online-lookup">
              {!lookupOpen ? (
                <button className="button button-outline" type="button" onClick={() => setLookupOpen(true)}>⌕ Look up a book online</button>
              ) : (
                <form className="online-lookup-form" onSubmit={(event) => void runLookup(event)}>
                  <label htmlFor={`${idPrefix}-lookup-search`}>Search Google Books</label>
                  <div className="online-lookup-row">
                    <input
                      id={`${idPrefix}-lookup-search`}
                      type="search"
                      value={lookupQuery}
                      onChange={(event) => setLookupQuery(event.target.value)}
                      placeholder="Title, author, or ISBN"
                    />
                    <button className="button button-primary" type="submit" disabled={lookupBusy}>{lookupBusy ? 'Searching…' : 'Search'}</button>
                  </div>
                  <p className="field-help">Imported details are stored in this club’s catalog after you review and save them. Nothing is saved from an online search alone.</p>
                  {lookupError && <p className="auth-error" role="alert">{lookupError}</p>}
                  {lookupResults.length > 0 && (
                    <div className="book-results" aria-label="Online book results">
                      {lookupResults.map((result) => (
                        <button
                          className="book-result"
                          key={result.sourceId}
                          type="button"
                          onClick={() => chooseLookupResult(result)}
                        >
                          <BookThumb book={lookupPreview(result)} />
                          <BookSummary book={lookupPreview(result)} />
                          <span aria-hidden="true">Import →</span>
                        </button>
                      ))}
                    </div>
                  )}
                </form>
              )}
            </div>
          )}
        </>
      )}

      {selectedBook && !manualMode && (
        <div className="selected-book">
          <BookThumb book={selectedBook} />
          <BookSummary book={selectedBook} />
          <button className="text-button" type="button" onClick={() => onSelectBook('')}>Choose another</button>
        </div>
      )}

      {!selectedBook && !manualMode && (
        <button className="button button-outline" type="button" onClick={() => onManualModeChange(true)}>＋ Add a book manually</button>
      )}

      {manualMode && (
        <div className="manual-book">
          <p className="field-help">Enter the book once here. It will be saved to this club’s catalog and can be reused for reading history and recommendations.</p>
          {lookupNotice && <p className="info-message" role="status">{lookupNotice}</p>}
          <label htmlFor={`${idPrefix}-title`}>Title</label>
          <input id={`${idPrefix}-title`} required maxLength={300} value={draft.title} onChange={(event) => updateField('title', event.target.value)} placeholder="Book title" />
          <label htmlFor={`${idPrefix}-authors`}>Author(s)</label>
          <input id={`${idPrefix}-authors`} required value={draft.authors} onChange={(event) => updateField('authors', event.target.value)} placeholder="Separate multiple authors with commas" />
          <div className="book-form-grid">
            <div>
              <label htmlFor={`${idPrefix}-published`}>Publication date or year <span className="optional-label">OPTIONAL</span></label>
              <input id={`${idPrefix}-published`} maxLength={40} value={draft.publishedDate} onChange={(event) => updateField('publishedDate', event.target.value)} placeholder="e.g. 2021 or 2021-05" />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-publisher`}>Publisher <span className="optional-label">OPTIONAL</span></label>
              <input id={`${idPrefix}-publisher`} maxLength={200} value={draft.publisher} onChange={(event) => updateField('publisher', event.target.value)} placeholder="Publisher" />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-isbn13`}>ISBN-13 <span className="optional-label">OPTIONAL</span></label>
              <input id={`${idPrefix}-isbn13`} maxLength={20} value={draft.isbn13} onChange={(event) => updateField('isbn13', event.target.value)} placeholder="978…" />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-isbn10`}>ISBN-10 <span className="optional-label">OPTIONAL</span></label>
              <input id={`${idPrefix}-isbn10`} maxLength={20} value={draft.isbn10} onChange={(event) => updateField('isbn10', event.target.value)} placeholder="0…" />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-pages`}>Page count <span className="optional-label">OPTIONAL</span></label>
              <input id={`${idPrefix}-pages`} inputMode="numeric" value={draft.pageCount} onChange={(event) => updateField('pageCount', event.target.value)} placeholder="e.g. 320" />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-language`}>Language <span className="optional-label">OPTIONAL</span></label>
              <input id={`${idPrefix}-language`} maxLength={20} value={draft.language} onChange={(event) => updateField('language', event.target.value)} placeholder="e.g. English" />
            </div>
          </div>
          <label htmlFor={`${idPrefix}-subtitle`}>Subtitle <span className="optional-label">OPTIONAL</span></label>
          <input id={`${idPrefix}-subtitle`} maxLength={300} value={draft.subtitle} onChange={(event) => updateField('subtitle', event.target.value)} placeholder="Subtitle or edition note" />
          <label htmlFor={`${idPrefix}-categories`}>Categories or genres <span className="optional-label">OPTIONAL</span></label>
          <input id={`${idPrefix}-categories`} value={draft.categories} onChange={(event) => updateField('categories', event.target.value)} placeholder="Separate with commas" />
          <label htmlFor={`${idPrefix}-cover`}>Cover image URL <span className="optional-label">OPTIONAL</span></label>
          <input id={`${idPrefix}-cover`} maxLength={2048} value={draft.coverURL} onChange={(event) => updateField('coverURL', event.target.value)} placeholder="https://…" />
          <label htmlFor={`${idPrefix}-description`}>Description <span className="optional-label">OPTIONAL</span></label>
          <textarea id={`${idPrefix}-description`} rows={3} maxLength={10000} value={draft.description} onChange={(event) => updateField('description', event.target.value)} placeholder="Publisher description or a short note" />
          {reusable && reusable.id !== excludeBookId && (
            <p className="info-message">This ISBN or provider edition already matches “{reusable.title}”. Saving will reuse that catalog record.</p>
          )}
          {possibleDuplicates.length > 0 && (
            <div className="duplicate-warning" role="status">
              <strong>Possible duplicate in this club</strong>
              <p>{possibleDuplicates.map((book) => book.title).join(', ')} has the same title and first author. Select the saved book above if it is the same edition.</p>
              <label className="checkbox-label">
                <input type="checkbox" checked={allowDuplicate} onChange={(event) => onAllowDuplicateChange(event.target.checked)} />
                This is a different edition or a separate book
              </label>
            </div>
          )}
          <button
            className="text-button"
            type="button"
            onClick={() => {
              onManualModeChange(false)
              onDraftChange(emptyBookForm())
              onAllowDuplicateChange(false)
              setLookupNotice('')
              setLookupResults([])
              setLookupError(null)
            }}
          >
            ← Search saved books instead
          </button>
        </div>
      )}
    </fieldset>
  )
}

function bookWritePayload(metadata: BookMetadata) {
  return {
    ...metadata,
    subtitle: metadata.subtitle ?? deleteField(),
    publisher: metadata.publisher ?? deleteField(),
    publishedDate: metadata.publishedDate ?? deleteField(),
    description: metadata.description ?? deleteField(),
    isbn10: metadata.isbn10 ?? deleteField(),
    isbn13: metadata.isbn13 ?? deleteField(),
    pageCount: metadata.pageCount ?? deleteField(),
    categories: metadata.categories?.length ? metadata.categories : deleteField(),
    language: metadata.language ?? deleteField(),
    coverURL: metadata.coverURL ?? deleteField(),
    providerWorkId: metadata.providerWorkId ?? deleteField(),
    providerEditionId: metadata.providerEditionId ?? deleteField(),
  }
}

export function BooksPage({ services, club, currentUid }: { services: FirebaseServices; club: BookClub; currentUid: string }) {
  const { books, error: booksError } = useClubBooks(services, club.clubId)
  const [entries, setEntries] = useState<ReadingEntry[] | null>(null)
  const [entriesError, setEntriesError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const canManage = club.role === 'owner' || club.role === 'admin'

  useEffect(() => {
    return onSnapshot(collection(services.firestore, 'clubs', club.clubId, 'readingHistory'), (snapshot) => {
      setEntries(snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }) as ReadingEntry))
      setEntriesError(null)
    }, () => {
      setEntries([])
      setEntriesError('Could not load this club’s reading history.')
    })
  }, [club.clubId, services.firestore])

  const bookMap = useMemo(() => new Map((books ?? []).map((book) => [book.id, book])), [books])
  const visibleEntries = useMemo(() => (entries ?? [])
    .filter((entry) => {
      const book = bookMap.get(entry.bookId)
      return book ? matchesBookQuery(book, search) : search.trim().length === 0
    })
    .sort((a, b) => (b.readAt?.toMillis() ?? 0) - (a.readAt?.toMillis() ?? 0)), [bookMap, entries, search])
  const visibleBooks = useMemo(() => sortedBooks(books ?? []).filter((book) => matchesBookQuery(book, search)), [books, search])

  return (
    <div className="page-stack">
      <div className="page-header">
        <div><p className="eyebrow">THE STORIES YOU’VE SHARED</p><h1>Books we’ve read</h1><p className="page-intro">A shared reading history for {club.clubName}, with one reusable catalog so the same book can be added to history and recommendations.</p></div>
        {canManage && <Link className="button button-primary" to="/reading-history/new">＋ Add a club read</Link>}
      </div>
      <label className="directory-search-label" htmlFor="book-history-search">Search reading history and catalog</label>
      <input id="book-history-search" className="directory-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search titles, authors, ISBN, or genres" />
      {entriesError && <p className="auth-error" role="alert">{entriesError}</p>}
      {booksError && <p className="auth-error" role="alert">{booksError}</p>}

      <section className="list-card">
        <div className="list-card-heading"><h2>Reading history</h2><span className="sample-label">CLUB MEMBERS ONLY</span></div>
        {entries === null ? <p role="status" className="field-help">Loading reading history…</p> : visibleEntries.length === 0 ? (
          <div className="empty-hint"><span aria-hidden="true">▤</span> {search.trim() ? 'No reading-history entry matches that search.' : 'No books have been added to the club’s reading history yet.'}</div>
        ) : visibleEntries.map((entry) => {
          const book = bookMap.get(entry.bookId)
          return (
            <div className="book-list-item" key={entry.id}>
              {book ? <BookThumb book={book} /> : <div className="mini-cover cover-green" aria-hidden="true">?</div>}
              <div className="list-item-copy">
                <h3>{book?.title ?? 'Book metadata unavailable'}</h3>
                <p>{book ? describeBook(book) : 'This entry references a book that is no longer in the catalog.'}</p>
                <p className="muted">
                  {entry.readAt ? `Read ${formatReadMonth(entry.readAt.toDate())}` : 'Read date not recorded'}
                  {entry.clubRating ? ` · Club rating ${entry.clubRating}/5` : ''}
                </p>
                {entry.clubNotes && <p className="book-club-note">{entry.clubNotes}</p>}
              </div>
              {canManage && <Link className="text-link" to={`/reading-history/${entry.id}/edit`}>Edit entry</Link>}
            </div>
          )
        })}
      </section>

      <section className="list-card">
        <div className="list-card-heading"><h2>Club book catalog</h2><span className="sample-label">{visibleBooks.length} SAVED BOOK{visibleBooks.length === 1 ? '' : 'S'}</span></div>
        <p className="field-help">Saved bibliographic details stay separate from club reading dates, notes, and recommendations. Manual books can be corrected at any time.</p>
        {books === null ? <p role="status" className="field-help">Loading catalog…</p> : visibleBooks.length === 0 ? (
          <div className="empty-hint"><span aria-hidden="true">▤</span> {search.trim() ? 'No saved book matches that search.' : 'The catalog is empty. Add a club read or suggest a book to create the first record.'}</div>
        ) : visibleBooks.map((book) => {
          const canEdit = canManage || book.createdBy === currentUid
          return (
            <div className="catalog-book-item" key={book.id}>
              <BookThumb book={book} />
              <BookSummary book={book} />
              {canEdit && <Link className="text-link" to={`/books/${book.id}/edit`}>Correct details</Link>}
            </div>
          )
        })}
      </section>
      <p className="demo-footnote">Book metadata is visible only to active members of {club.clubName}.</p>
    </div>
  )
}

export function ReadingEntryEditorPage({ services, club, currentUid }: { services: FirebaseServices; club: BookClub; currentUid: string }) {
  const { entryId } = useParams()
  const navigate = useNavigate()
  const { books, error: booksError } = useClubBooks(services, club.clubId)
  const events = useClubEvents(services, club.clubId)
  const canManage = club.role === 'owner' || club.role === 'admin'
  const [loading, setLoading] = useState(Boolean(entryId))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedBookId, setSelectedBookId] = useState('')
  const [manualMode, setManualMode] = useState(false)
  const [draft, setDraft] = useState<BookFormValues>(emptyBookForm())
  const [allowDuplicate, setAllowDuplicate] = useState(false)
  const [readMonth, setReadMonth] = useState('')
  const [discussionEventId, setDiscussionEventId] = useState('')
  const [clubRating, setClubRating] = useState('')
  const [clubNotes, setClubNotes] = useState('')

  useEffect(() => {
    if (!entryId) return
    return onSnapshot(doc(services.firestore, 'clubs', club.clubId, 'readingHistory', entryId), (snapshot) => {
      if (!snapshot.exists()) {
        setError('This reading-history entry could not be found.')
        setLoading(false)
        return
      }
      const data = snapshot.data()
      setSelectedBookId(typeof data.bookId === 'string' ? data.bookId : '')
      setReadMonth(data.readAt instanceof Timestamp ? dateToReadMonth(data.readAt.toDate()) : '')
      setDiscussionEventId(typeof data.discussionEventId === 'string' ? data.discussionEventId : '')
      setClubRating(typeof data.clubRating === 'number' ? String(data.clubRating) : '')
      setClubNotes(typeof data.clubNotes === 'string' ? data.clubNotes : '')
      setLoading(false)
    }, () => {
      setError('This reading-history entry is unavailable to your account.')
      setLoading(false)
    })
  }, [club.clubId, entryId, services.firestore])

  async function resolveBookId(): Promise<string> {
    if (!manualMode && selectedBookId) return selectedBookId
    if (!manualMode) throw new Error('Choose a saved book or add one manually.')
    const metadata = normalizeBookForm(draft)
    const reusable = findReusableBook(books ?? [], metadata)
    if (reusable) return reusable.id
    if (findPossibleDuplicates(books ?? [], metadata).length > 0 && !allowDuplicate) {
      throw new Error('A similar book is already saved. Select it above, or confirm that this is a different edition.')
    }
    const created = await addDoc(collection(services.firestore, 'clubs', club.clubId, 'books'), {
      ...bookCreatePayload(metadata),
      createdBy: currentUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
    return created.id
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      if (!canManage) throw new Error('Only a club owner or admin can manage reading history.')
      const bookId = await resolveBookId()
      const readAt = readMonth ? Timestamp.fromDate(readMonthToDate(readMonth)) : undefined
      const rating = clubRating ? Number(clubRating) : undefined
      if (rating !== undefined && (!Number.isInteger(rating) || rating < 1 || rating > 5)) throw new Error('Choose a rating between 1 and 5.')
      const notes = clubNotes.trim()
      if (notes.length > 4000) throw new Error('Club notes must be 4,000 characters or fewer.')

      const payload = {
        bookId,
        readAt: readAt ?? deleteField(),
        discussionEventId: discussionEventId || deleteField(),
        clubRating: rating ?? deleteField(),
        clubNotes: notes || deleteField(),
        updatedAt: serverTimestamp(),
      }

      if (entryId) {
        await updateDoc(doc(services.firestore, 'clubs', club.clubId, 'readingHistory', entryId), payload)
      } else {
        await addDoc(collection(services.firestore, 'clubs', club.clubId, 'readingHistory'), {
          bookId,
          ...(readAt ? { readAt } : {}),
          ...(discussionEventId ? { discussionEventId } : {}),
          ...(rating !== undefined ? { clubRating: rating } : {}),
          ...(notes ? { clubNotes: notes } : {}),
          addedBy: currentUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      }
      navigate('/books')
    } catch (cause) {
      setError(cause instanceof Error && !('code' in cause) ? cause.message : 'Could not save this reading-history entry. Check the details and your admin access.')
    } finally {
      setSaving(false)
    }
  }

  if (!canManage) return <div className="page-stack"><p className="auth-error" role="alert">Only a club owner or admin can manage reading history.</p><Link className="text-link" to="/books">← Back to books</Link></div>
  if (loading || books === null) return <p role="status" className="field-help">Loading reading entry…</p>

  return (
    <div className="page-stack narrow-page">
      <div className="page-header"><div><p className="eyebrow">{entryId ? 'UPDATE THE RECORD' : 'ADD TO THE SHELF'}</p><h1>{entryId ? 'Edit club read' : 'Add a club read'}</h1><p className="page-intro">Choose a saved book or enter one manually. Bibliographic details stay in the catalog; reading dates and notes stay with this entry.</p></div></div>
      <form className="form-card" onSubmit={(event) => void handleSubmit(event)}>
        <BookSelector
          idPrefix="reading"
          books={sortedBooks(books ?? [])}
          selectedBookId={selectedBookId}
          onSelectBook={setSelectedBookId}
          manualMode={manualMode}
          onManualModeChange={setManualMode}
          draft={draft}
          onDraftChange={setDraft}
          allowDuplicate={allowDuplicate}
          onAllowDuplicateChange={setAllowDuplicate}
        />
        <div className="book-form-grid">
          <div>
            <label htmlFor="reading-month">Month read <span className="optional-label">OPTIONAL</span></label>
            <input id="reading-month" type="month" value={readMonth} onChange={(event) => setReadMonth(event.target.value)} />
          </div>
          <div>
            <label htmlFor="reading-rating">Club rating <span className="optional-label">OPTIONAL</span></label>
            <select id="reading-rating" value={clubRating} onChange={(event) => setClubRating(event.target.value)}>
              <option value="">No rating</option>
              {[1, 2, 3, 4, 5].map((rating) => <option key={rating} value={rating}>{rating} / 5</option>)}
            </select>
          </div>
        </div>
        <label htmlFor="reading-event">Discussion event <span className="optional-label">OPTIONAL</span></label>
        <select id="reading-event" value={discussionEventId} onChange={(event) => setDiscussionEventId(event.target.value)}>
          <option value="">No linked event</option>
          {events.filter((event) => event.startsAt instanceof Timestamp).map((event) => (
            <option key={event.id} value={event.id}>{event.title} · {formatEventDatePart(event.startsAt.toDate(), event.timezone, 'date')}</option>
          ))}
        </select>
        <label htmlFor="reading-notes">Club notes <span className="optional-label">OPTIONAL</span></label>
        <textarea id="reading-notes" rows={4} maxLength={4000} value={clubNotes} onChange={(event) => setClubNotes(event.target.value)} placeholder="What did the club think? Keep publisher metadata separate." />
        {booksError && <p className="auth-error" role="alert">{booksError}</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : entryId ? 'Save changes' : 'Add to reading history'}</button>
        <Link className="text-link back-link" to="/books">Cancel</Link>
      </form>
    </div>
  )
}

export function BookEditorPage({ services, club, currentUid }: { services: FirebaseServices; club: BookClub; currentUid: string }) {
  const { bookId } = useParams()
  const navigate = useNavigate()
  const { books } = useClubBooks(services, club.clubId)
  const [draft, setDraft] = useState<BookFormValues>(emptyBookForm())
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [allowDuplicate, setAllowDuplicate] = useState(false)
  const [createdBy, setCreatedBy] = useState('')
  const canManage = club.role === 'owner' || club.role === 'admin'

  useEffect(() => {
    if (!bookId) return
    return onSnapshot(doc(services.firestore, 'clubs', club.clubId, 'books', bookId), (snapshot) => {
      if (!snapshot.exists()) {
        setError('This saved book could not be found.')
        setLoading(false)
        return
      }
      const book = { id: snapshot.id, ...snapshot.data() } as ClubBook
      setDraft(bookFormFromBook(book))
      setCreatedBy(book.createdBy)
      setLoading(false)
    }, () => {
      setError('This saved book is unavailable to your account.')
      setLoading(false)
    })
  }, [bookId, club.clubId, services.firestore])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      if (!bookId) throw new Error('This saved book could not be found.')
      if (!canManage && createdBy !== currentUid) throw new Error('Only a club admin or the member who added this book can correct its details.')
      const metadata = normalizeBookForm(draft)
      if (findPossibleDuplicates(books ?? [], metadata, bookId).length > 0 && !allowDuplicate) {
        throw new Error('A similar book is already saved. Confirm that this is a different edition before saving.')
      }
      await updateDoc(doc(services.firestore, 'clubs', club.clubId, 'books', bookId), {
        ...bookWritePayload(metadata),
        updatedAt: serverTimestamp(),
      })
      navigate('/books')
    } catch (cause) {
      setError(cause instanceof Error && !('code' in cause) ? cause.message : 'Could not update this book. Check the details and your access.')
    } finally {
      setSaving(false)
    }
  }

  if (loading || books === null) return <p role="status" className="field-help">Loading book…</p>
  if (!bookId || (!canManage && createdBy !== currentUid)) return <div className="page-stack"><p className="auth-error" role="alert">{error ?? 'Only a club admin or the member who added this book can correct its details.'}</p><Link className="text-link" to="/books">← Back to books</Link></div>

  return (
    <div className="page-stack narrow-page">
      <div className="page-header"><div><p className="eyebrow">KEEP THE CATALOG TIDY</p><h1>Correct book details</h1><p className="page-intro">Update bibliographic metadata for this club. Reading dates, notes, and recommendations remain separate records.</p></div></div>
      <form className="form-card" onSubmit={(event) => void handleSubmit(event)}>
        <label htmlFor="edit-book-title">Title</label>
        <input id="edit-book-title" required maxLength={300} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
        <label htmlFor="edit-book-authors">Author(s)</label>
        <input id="edit-book-authors" required value={draft.authors} onChange={(event) => setDraft({ ...draft, authors: event.target.value })} placeholder="Separate multiple authors with commas" />
        <div className="book-form-grid">
          <div><label htmlFor="edit-book-published">Publication date or year <span className="optional-label">OPTIONAL</span></label><input id="edit-book-published" maxLength={40} value={draft.publishedDate} onChange={(event) => setDraft({ ...draft, publishedDate: event.target.value })} /></div>
          <div><label htmlFor="edit-book-publisher">Publisher <span className="optional-label">OPTIONAL</span></label><input id="edit-book-publisher" maxLength={200} value={draft.publisher} onChange={(event) => setDraft({ ...draft, publisher: event.target.value })} /></div>
          <div><label htmlFor="edit-book-isbn13">ISBN-13 <span className="optional-label">OPTIONAL</span></label><input id="edit-book-isbn13" maxLength={20} value={draft.isbn13} onChange={(event) => setDraft({ ...draft, isbn13: event.target.value })} /></div>
          <div><label htmlFor="edit-book-isbn10">ISBN-10 <span className="optional-label">OPTIONAL</span></label><input id="edit-book-isbn10" maxLength={20} value={draft.isbn10} onChange={(event) => setDraft({ ...draft, isbn10: event.target.value })} /></div>
          <div><label htmlFor="edit-book-pages">Page count <span className="optional-label">OPTIONAL</span></label><input id="edit-book-pages" inputMode="numeric" value={draft.pageCount} onChange={(event) => setDraft({ ...draft, pageCount: event.target.value })} /></div>
          <div><label htmlFor="edit-book-language">Language <span className="optional-label">OPTIONAL</span></label><input id="edit-book-language" maxLength={20} value={draft.language} onChange={(event) => setDraft({ ...draft, language: event.target.value })} /></div>
        </div>
        <label htmlFor="edit-book-subtitle">Subtitle <span className="optional-label">OPTIONAL</span></label>
        <input id="edit-book-subtitle" maxLength={300} value={draft.subtitle} onChange={(event) => setDraft({ ...draft, subtitle: event.target.value })} />
        <label htmlFor="edit-book-categories">Categories or genres <span className="optional-label">OPTIONAL</span></label>
        <input id="edit-book-categories" value={draft.categories} onChange={(event) => setDraft({ ...draft, categories: event.target.value })} placeholder="Separate with commas" />
        <label htmlFor="edit-book-cover">Cover image URL <span className="optional-label">OPTIONAL</span></label>
        <input id="edit-book-cover" maxLength={2048} value={draft.coverURL} onChange={(event) => setDraft({ ...draft, coverURL: event.target.value })} />
        <label htmlFor="edit-book-description">Description <span className="optional-label">OPTIONAL</span></label>
        <textarea id="edit-book-description" rows={4} maxLength={10000} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
        {(() => {
          let duplicates: ClubBook[] = []
          try {
            duplicates = findPossibleDuplicates(books ?? [], normalizeBookForm(draft), bookId)
          } catch {
            duplicates = []
          }
          return duplicates.length > 0 && (
            <div className="duplicate-warning" role="status">
              <strong>Possible duplicate in this club</strong>
              <p>{duplicates.map((book) => book.title).join(', ')} has the same title and first author.</p>
              <label className="checkbox-label"><input type="checkbox" checked={allowDuplicate} onChange={(event) => setAllowDuplicate(event.target.checked)} /> This is a different edition or a separate book</label>
            </div>
          )
        })()}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save book details'}</button>
        <Link className="text-link back-link" to="/books">Cancel</Link>
      </form>
    </div>
  )
}

export function RecommendationsPage({ services, club, currentUid }: { services: FirebaseServices; club: BookClub; currentUid: string }) {
  const { books, error: booksError } = useClubBooks(services, club.clubId)
  const members = useClubMembers(services, club.clubId)
  const [recommendations, setRecommendations] = useState<Recommendation[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | RecommendationStatus>('all')
  const [busyId, setBusyId] = useState('')
  const canManage = club.role === 'owner' || club.role === 'admin'

  useEffect(() => {
    return onSnapshot(collection(services.firestore, 'clubs', club.clubId, 'recommendations'), (snapshot) => {
      setRecommendations(snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }) as Recommendation))
      setError(null)
    }, () => {
      setRecommendations([])
      setError('Could not load this club’s recommendations.')
    })
  }, [club.clubId, services.firestore])

  const bookMap = useMemo(() => new Map((books ?? []).map((book) => [book.id, book])), [books])
  const visible = useMemo(() => (recommendations ?? [])
    .filter((recommendation) => statusFilter === 'all' || recommendation.status === statusFilter)
    .filter((recommendation) => {
      const book = bookMap.get(recommendation.bookId)
      return book ? matchesBookQuery(book, search) || (recommendation.note ?? '').toLocaleLowerCase().includes(search.toLocaleLowerCase()) : search.trim().length === 0
    })
    .sort((a, b) => recommendationStatuses.indexOf(a.status) - recommendationStatuses.indexOf(b.status)
      || (bookMap.get(a.bookId)?.title ?? '').localeCompare(bookMap.get(b.bookId)?.title ?? '')), [bookMap, recommendations, search, statusFilter])

  async function updateStatus(recommendation: Recommendation, status: RecommendationStatus) {
    setBusyId(recommendation.id)
    setError(null)
    try {
      await updateDoc(doc(services.firestore, 'clubs', club.clubId, 'recommendations', recommendation.id), {
        status,
        statusUpdatedBy: currentUid,
        updatedAt: serverTimestamp(),
      })
    } catch {
      setError('Could not update this recommendation. Only club admins can change its status.')
    } finally {
      setBusyId('')
    }
  }

  async function removeRecommendation(recommendation: Recommendation) {
    const title = bookMap.get(recommendation.bookId)?.title ?? 'this recommendation'
    if (!window.confirm(`Delete the recommendation for “${title}”?`)) return
    setBusyId(recommendation.id)
    setError(null)
    try {
      await deleteDoc(doc(services.firestore, 'clubs', club.clubId, 'recommendations', recommendation.id))
    } catch {
      setError('Could not delete this recommendation.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="page-stack">
      <div className="page-header">
        <div><p className="eyebrow">IDEAS FOR THE NEXT CHAPTER</p><h1>Book ideas</h1><p className="page-intro">Recommendations shared with {club.clubName}. Every suggestion reuses the club’s saved book catalog instead of copying metadata.</p></div>
        <Link className="button button-primary" to="/recommendations/new">＋ Suggest a book</Link>
      </div>
      <div className="book-filter-row">
        <input className="directory-search" type="search" aria-label="Search recommendations" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search titles, authors, or notes" />
        <select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | RecommendationStatus)}>
          <option value="all">All statuses</option>
          {recommendationStatuses.map((status) => <option key={status} value={status}>{recommendationLabels[status]}</option>)}
        </select>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {booksError && <p className="auth-error" role="alert">{booksError}</p>}
      {recommendations === null ? <p role="status" className="field-help">Loading recommendations…</p> : visible.length === 0 ? (
        <section className="list-card empty-state-card">
          <div className="empty-illustration" aria-hidden="true">✳</div>
          <h2>{search.trim() || statusFilter !== 'all' ? 'No book ideas match those filters.' : 'Every great read starts somewhere.'}</h2>
          <p>Suggest a book and it will gather here for the club to consider.</p>
          <Link className="button button-primary" to="/recommendations/new">＋ Suggest a book</Link>
        </section>
      ) : (
        <section className="recommendation-list" aria-label="Club book recommendations">
          {visible.map((recommendation) => {
            const book = bookMap.get(recommendation.bookId)
            const isAuthor = recommendation.recommendedBy === currentUid
            return (
              <article className="recommendation-card" key={recommendation.id}>
                {book ? <BookThumb book={book} /> : <div className="mini-cover cover-green" aria-hidden="true">?</div>}
                <div className="recommendation-copy">
                  <div className="event-title-row"><h2>{book?.title ?? 'Book metadata unavailable'}</h2><span className={`status-pill status-${recommendation.status}`}>{recommendationLabels[recommendation.status]}</span></div>
                  <p>{book ? describeBook(book) : 'This suggestion references a book that is no longer in the catalog.'}</p>
                  <p className="muted">Suggested by {members[recommendation.recommendedBy] ?? 'a club member'}</p>
                  {recommendation.note && <p className="book-club-note">{recommendation.note}</p>}
                  <div className="recommendation-actions">
                    {canManage && (
                      <label className="inline-status">Status
                        <select value={recommendation.status} disabled={busyId === recommendation.id} onChange={(event) => void updateStatus(recommendation, event.target.value as RecommendationStatus)}>
                          {recommendationStatuses.map((status) => <option key={status} value={status}>{recommendationLabels[status]}</option>)}
                        </select>
                      </label>
                    )}
                    {(isAuthor || canManage) && <Link className="text-link" to={`/recommendations/${recommendation.id}/edit`}>{isAuthor ? 'Edit note' : 'Edit'}</Link>}
                    {(isAuthor || canManage) && <button className="text-button" type="button" disabled={busyId === recommendation.id} onClick={() => void removeRecommendation(recommendation)}>Delete</button>}
                  </div>
                </div>
              </article>
            )
          })}
        </section>
      )}
    </div>
  )
}

export function RecommendationEditorPage({ services, club, currentUid }: { services: FirebaseServices; club: BookClub; currentUid: string }) {
  const { recommendationId } = useParams()
  const navigate = useNavigate()
  const { books } = useClubBooks(services, club.clubId)
  const canManage = club.role === 'owner' || club.role === 'admin'
  const [loading, setLoading] = useState(Boolean(recommendationId))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedBookId, setSelectedBookId] = useState('')
  const [manualMode, setManualMode] = useState(false)
  const [draft, setDraft] = useState<BookFormValues>(emptyBookForm())
  const [allowDuplicate, setAllowDuplicate] = useState(false)
  const [note, setNote] = useState('')
  const [status, setStatus] = useState<RecommendationStatus>('suggested')
  const [recommendedBy, setRecommendedBy] = useState('')
  const [originalStatus, setOriginalStatus] = useState<RecommendationStatus>('suggested')
  const existingBook = books?.find((book) => book.id === selectedBookId)

  useEffect(() => {
    if (!recommendationId) return
    return onSnapshot(doc(services.firestore, 'clubs', club.clubId, 'recommendations', recommendationId), (snapshot) => {
      if (!snapshot.exists()) {
        setError('This recommendation could not be found.')
        setLoading(false)
        return
      }
      const data = snapshot.data()
      setSelectedBookId(typeof data.bookId === 'string' ? data.bookId : '')
      setNote(typeof data.note === 'string' ? data.note : '')
      setStatus(recommendationStatuses.includes(data.status) ? data.status : 'suggested')
      setOriginalStatus(recommendationStatuses.includes(data.status) ? data.status : 'suggested')
      setRecommendedBy(typeof data.recommendedBy === 'string' ? data.recommendedBy : '')
      setLoading(false)
    }, () => {
      setError('This recommendation is unavailable to your account.')
      setLoading(false)
    })
  }, [club.clubId, recommendationId, services.firestore])

  async function resolveBookId(): Promise<string> {
    if (!manualMode && selectedBookId) return selectedBookId
    if (!manualMode) throw new Error('Choose a saved book or add one manually.')
    const metadata = normalizeBookForm(draft)
    const reusable = findReusableBook(books ?? [], metadata)
    if (reusable) return reusable.id
    if (findPossibleDuplicates(books ?? [], metadata).length > 0 && !allowDuplicate) {
      throw new Error('A similar book is already saved. Select it above, or confirm that this is a different edition.')
    }
    const created = await addDoc(collection(services.firestore, 'clubs', club.clubId, 'books'), {
      ...bookCreatePayload(metadata),
      createdBy: currentUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
    return created.id
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const trimmedNote = note.trim()
      if (trimmedNote.length > 2000) throw new Error('Recommendation notes must be 2,000 characters or fewer.')
      if (recommendationId) {
        if (recommendedBy !== currentUid && !canManage) throw new Error('Only the member who suggested this book or a club admin can edit it.')
        const payload: Record<string, unknown> = {
          note: trimmedNote || deleteField(),
          updatedAt: serverTimestamp(),
        }
        if (canManage) {
          payload.status = status
          if (status !== originalStatus) payload.statusUpdatedBy = currentUid
        }
        await updateDoc(doc(services.firestore, 'clubs', club.clubId, 'recommendations', recommendationId), payload)
      } else {
        const bookId = await resolveBookId()
        await addDoc(collection(services.firestore, 'clubs', club.clubId, 'recommendations'), {
          bookId,
          recommendedBy: currentUid,
          ...(trimmedNote ? { note: trimmedNote } : {}),
          status: 'suggested',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      }
      navigate('/recommendations')
    } catch (cause) {
      setError(cause instanceof Error && !('code' in cause) ? cause.message : 'Could not save this recommendation. Check the details and your access.')
    } finally {
      setSaving(false)
    }
  }

  if (loading || books === null) return <p role="status" className="field-help">Loading recommendation…</p>
  if (recommendationId && recommendedBy !== currentUid && !canManage) {
    return <div className="page-stack"><p className="auth-error" role="alert">{error ?? 'Only the member who suggested this book or a club admin can edit it.'}</p><Link className="text-link" to="/recommendations">← Back to book ideas</Link></div>
  }

  return (
    <div className="page-stack narrow-page">
      <div className="page-header"><div><p className="eyebrow">{recommendationId ? 'REFINE THE IDEA' : 'ADD TO THE PILE'}</p><h1>{recommendationId ? 'Edit recommendation' : 'Suggest a book'}</h1><p className="page-intro">Search the club’s saved catalog first, then add a book manually if it is not there yet.</p></div></div>
      <form className="form-card" onSubmit={(event) => void handleSubmit(event)}>
        {recommendationId ? (
          <div className="selected-book">
            {existingBook ? <BookThumb book={existingBook} /> : <div className="mini-cover cover-green" aria-hidden="true">?</div>}
            {existingBook ? <BookSummary book={existingBook} /> : <p className="field-help">Book metadata unavailable. The recommendation still references its saved book ID.</p>}
          </div>
        ) : (
          <BookSelector
            idPrefix="recommendation"
            books={sortedBooks(books ?? [])}
            selectedBookId={selectedBookId}
            onSelectBook={setSelectedBookId}
            manualMode={manualMode}
            onManualModeChange={setManualMode}
            draft={draft}
            onDraftChange={setDraft}
            allowDuplicate={allowDuplicate}
            onAllowDuplicateChange={setAllowDuplicate}
          />
        )}
        <label htmlFor="recommendation-note">Why this book? <span className="optional-label">OPTIONAL</span></label>
        <textarea id="recommendation-note" rows={4} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="A reason, a memory, or why it would suit the club" />
        {recommendationId && canManage && (
          <div>
            <label htmlFor="recommendation-status">Status</label>
            <select id="recommendation-status" value={status} onChange={(event) => setStatus(event.target.value as RecommendationStatus)}>
              {recommendationStatuses.map((option) => <option key={option} value={option}>{recommendationLabels[option]}</option>)}
            </select>
          </div>
        )}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : recommendationId ? 'Save changes' : 'Suggest this book'}</button>
        <Link className="text-link back-link" to="/recommendations">Cancel</Link>
      </form>
    </div>
  )
}
