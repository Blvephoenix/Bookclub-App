import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../ui/Icon'
import { useConfirm } from '../ui/confirm'
import { callFunction, canManageClub, friendlyError, useClubDoc } from '../lib/club'
import { formatReadMonth, matchesBookQuery, sortBooksByTitle, type ClubBook } from '../lib/books'
import { summarizeReviewsByBook, type ReviewSummary } from '../lib/reviews'
import { BookCover, BookSummary } from './BookCover'
import { CurrentReadCard } from './CurrentReadCard'
import { RatingSummary, Stars } from './StarRating'
import { useClubBooks, useClubReviews, useReadingHistory, useTimedOut, type BooksPageProps, type ReadingEntry } from './data'

type Tab = 'read' | 'all'
const tabs: Array<{ id: Tab; label: string }> = [
  { id: 'read', label: 'Read together' },
  { id: 'all', label: 'All saved books' },
]

export function BooksPage({ services, club, currentUid }: BooksPageProps) {
  const { books, error: booksError } = useClubBooks(services, club.clubId)
  const { items: entries, error: entriesError } = useReadingHistory(services, club.clubId)
  const { items: reviews } = useClubReviews(services, club.clubId)
  const clubDoc = useClubDoc(services, club.clubId)
  const clubDocTimedOut = useTimedOut(6000)
  const confirm = useConfirm()
  const canManage = canManageClub(club)
  const [tab, setTab] = useState<Tab>('read')
  const [search, setSearch] = useState('')
  const [busyBookId, setBusyBookId] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ read: null, all: null })

  const bookMap = useMemo(() => new Map((books ?? []).map((book) => [book.id, book])), [books])
  const ratings = useMemo(() => summarizeReviewsByBook(reviews ?? []), [reviews])
  const currentBookId = clubDoc?.currentBookId
  const currentBook = currentBookId ? bookMap.get(currentBookId) : undefined

  const visibleEntries = useMemo(() => (entries ?? [])
    .filter((entry) => {
      const book = bookMap.get(entry.bookId)
      return book ? matchesBookQuery(book, search) : search.trim().length === 0
    })
    .sort((left, right) => (right.readAt?.toMillis() ?? 0) - (left.readAt?.toMillis() ?? 0)), [bookMap, entries, search])
  const visibleBooks = useMemo(() => sortBooksByTitle(books ?? []).filter((book) => matchesBookQuery(book, search)), [books, search])

  async function setCurrentRead(book: ClubBook | null) {
    if (book && currentBook && currentBook.id !== book.id) {
      const ok = await confirm({
        title: 'Change the current read?',
        message: `Your club is reading “${currentBook.title}”. Switch to “${book.title}” instead?`,
        confirmLabel: 'Yes, switch',
      })
      if (!ok) return
    }
    setBusyBookId(book?.id ?? 'clear')
    setActionError(null)
    setNotice('')
    try {
      await callFunction(services, 'updateClub', { clubId: club.clubId, currentBookId: book ? book.id : null })
      setNotice(book ? `“${book.title}” is now your club’s current read.` : 'The current read has been cleared.')
    } catch (cause) {
      setActionError(friendlyError(cause, 'We couldn’t update the current read. Please try again.'))
    } finally {
      setBusyBookId('')
    }
  }

  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    const next: Tab = tab === 'read' ? 'all' : 'read'
    setTab(next)
    tabRefs.current[next]?.focus()
  }

  const searching = search.trim().length > 0

  return (
    <div className="page-stack bk">
      <div className="page-header">
        <div>
          <p className="eyebrow">THE STORIES YOU’VE SHARED</p>
          <h1>Our books</h1>
          <p className="page-intro">What {club.clubName} is reading now, and everything you’ve read together.</p>
        </div>
        {canManage && <Link className="button button-primary" to="/reading-history/new"><Icon name="plus" size={18} /> Add a book we’ve read</Link>}
      </div>

      <CurrentReadCard
        loading={books === null || (clubDoc === null && !clubDocTimedOut)}
        book={currentBook}
        missing={Boolean(currentBookId) && !currentBook}
        canManage={canManage}
        busy={busyBookId !== ''}
        onPickBook={() => { setTab('all'); window.setTimeout(() => tabRefs.current.all?.focus(), 0) }}
        onClear={() => void setCurrentRead(null)}
      />
      {actionError && <p className="auth-error" role="alert">{actionError}</p>}
      <p className="success-message bk-live-note" role="status">{notice}</p>

      <div className="bk-toolbar">
        <div className="bk-tabs" role="tablist" aria-label="Which books to show">
          {tabs.map((option) => (
            <button
              key={option.id}
              ref={(element) => { tabRefs.current[option.id] = element }}
              id={`books-tab-${option.id}`}
              className="bk-tab"
              type="button"
              role="tab"
              aria-selected={tab === option.id}
              aria-controls={`books-panel-${option.id}`}
              tabIndex={tab === option.id ? 0 : -1}
              onClick={() => setTab(option.id)}
              onKeyDown={handleTabKey}
            >
              {option.label}
              <span className="bk-tab-count">{option.id === 'read' ? entries?.length ?? '' : books?.length ?? ''}</span>
            </button>
          ))}
        </div>
        <div className="bk-search-box bk-toolbar-search">
          <Icon name="search" size={20} />
          <input type="search" aria-label="Search your club’s books" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by title or author" />
        </div>
      </div>
      {entriesError && <p className="auth-error" role="alert">{entriesError}</p>}
      {booksError && <p className="auth-error" role="alert">{booksError}</p>}

      {tab === 'read' ? (
        <section className="list-card" id="books-panel-read" role="tabpanel" aria-labelledby="books-tab-read">
          <h2 className="visually-hidden">Read together</h2>
          {entries === null || books === null ? <p role="status" className="bk-loading">Loading the books you’ve read…</p> : visibleEntries.length === 0 ? (
            <div className="bk-empty">
              <Icon name="book" size={24} />
              <p>{searching ? 'No book you’ve read together matches that search.' : 'No books have been added yet. Once your club finishes a book, it will be listed here.'}</p>
              {canManage && !searching && <Link className="button button-soft" to="/reading-history/new"><Icon name="plus" size={18} /> Add a book we’ve read</Link>}
            </div>
          ) : (
            <ul className="bk-list">
              {visibleEntries.map((entry) => (
                <ReadRow key={entry.id} entry={entry} book={bookMap.get(entry.bookId)} rating={ratings.get(entry.bookId)} canManage={canManage} />
              ))}
            </ul>
          )}
        </section>
      ) : (
        <section className="list-card" id="books-panel-all" role="tabpanel" aria-labelledby="books-tab-all">
          <h2 className="visually-hidden">All saved books</h2>
          <p className="bk-panel-intro">Every book your club has saved — ones you’ve read, ideas for later, and your current read.</p>
          {books === null ? <p role="status" className="bk-loading">Loading your club’s books…</p> : visibleBooks.length === 0 ? (
            <div className="bk-empty">
              <Icon name="book" size={24} />
              <p>{searching ? 'No saved book matches that search.' : 'No books saved yet. Suggest a book and it will appear here.'}</p>
              {!searching && <Link className="button button-soft" to="/recommendations/new"><Icon name="lightbulb" size={18} /> Suggest a book</Link>}
            </div>
          ) : (
            <ul className="bk-list">
              {visibleBooks.map((book) => {
                const isCurrent = book.id === currentBookId
                const rating = ratings.get(book.id)
                return (
                  <li className="bk-row" key={book.id}>
                    <BookCover book={book} />
                    <div className="bk-row-copy">
                      <BookSummary book={book} to={`/books/${book.id}`} />
                      {rating && <RatingSummary summary={rating} />}
                      {isCurrent && <span className="chip chip-peach"><Icon name="bookOpen" size={14} /> Currently reading</span>}
                    </div>
                    <div className="bk-row-actions">
                      {canManage && !isCurrent && (
                        <button className="button button-outline" type="button" disabled={busyBookId !== ''} onClick={() => void setCurrentRead(book)}>
                          {busyBookId === book.id ? 'Saving…' : 'Set as current read'}
                        </button>
                      )}
                      {(canManage || book.createdBy === currentUid) && (
                        <Link className="bk-link-button" to={`/books/${book.id}/edit`} aria-label={`Edit details of ${book.title}`}><Icon name="edit" size={16} /> Edit details</Link>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

function ReadRow({ entry, book, rating, canManage }: { entry: ReadingEntry; book: ClubBook | undefined; rating: ReviewSummary | undefined; canManage: boolean }) {
  return (
    <li className="bk-row">
      <BookCover book={book} />
      <div className="bk-row-copy">
        {book ? <BookSummary book={book} to={`/books/${book.id}`} /> : (
          <div className="bk-summary"><strong>A book that’s no longer saved</strong><span>Its details were removed from your club’s books.</span></div>
        )}
        <p className="bk-row-meta">
          <Icon name="calendar" size={15} /> {entry.readAt ? `Read ${formatReadMonth(entry.readAt.toDate())}` : 'Date not noted'}
        </p>
        {rating ? <RatingSummary summary={rating} /> : entry.clubRating ? (
          <span className="bk-rating-summary"><Stars value={entry.clubRating} /><span>Club rating {entry.clubRating}/5</span></span>
        ) : null}
        {entry.clubNotes && <p className="bk-note">{entry.clubNotes}</p>}
      </div>
      {canManage && (
        <div className="bk-row-actions">
          <Link className="bk-link-button" to={`/reading-history/${entry.id}/edit`} aria-label={`Edit the entry for ${book?.title ?? 'this book'}`}><Icon name="edit" size={16} /> Edit entry</Link>
        </div>
      )}
    </li>
  )
}
