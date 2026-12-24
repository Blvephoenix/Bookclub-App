import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CommentThread } from '../comments/CommentThread'
import { Icon } from '../ui/Icon'
import { useConfirm } from '../ui/confirm'
import { callFunction, canManageClub, friendlyError, useClubDoc, useClubMembers } from '../lib/club'
import { bookYear, formatReadMonth, type ClubBook } from '../lib/books'
import { BookCover } from './BookCover'
import { DiscussionQuestions, FindACopy } from './BookExtras'
import { ReviewSection } from './ReviewSection'
import { useClubBooks, useReadingHistory, type BooksPageProps, type ReadingEntry } from './data'

const DESCRIPTION_PREVIEW = 520

function Description({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false)
  const long = text.length > DESCRIPTION_PREVIEW
  const shown = !long || expanded ? text : `${text.slice(0, DESCRIPTION_PREVIEW).replace(/\s+\S*$/, '')}…`
  return (
    <div className="bk-description">
      <p>{shown}</p>
      {long && <button className="bk-link-button" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Show less' : 'Read more'}</button>}
    </div>
  )
}

function ReadHistory({ entries, book, canManage }: { entries: ReadingEntry[]; book: ClubBook; canManage: boolean }) {
  return (
    <section className="list-card bk-section" aria-labelledby="read-heading">
      <h2 id="read-heading">When we read it</h2>
      {entries.length === 0 ? (
        <>
          <p className="bk-quiet">Your club hasn’t marked this book as read yet.</p>
          {canManage && <Link className="button button-soft" to={`/reading-history/new?bookId=${encodeURIComponent(book.id)}`}><Icon name="plus" size={18} /> Add to books we’ve read</Link>}
        </>
      ) : (
        <ul className="bk-read-list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <div className="bk-review-head">
                <strong><Icon name="calendar" size={16} /> {entry.readAt ? `Read ${formatReadMonth(entry.readAt.toDate())}` : 'Read together (date not noted)'}</strong>
                {canManage && <Link className="bk-link-button" to={`/reading-history/${entry.id}/edit`}><Icon name="edit" size={16} /> Edit entry</Link>}
              </div>
              {entry.clubNotes && <p className="bk-note">{entry.clubNotes}</p>}
              {entry.clubRating && <p className="bk-quiet">Overall club rating: {entry.clubRating} out of 5</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function BookDetailPage({ services, club, currentUid }: BooksPageProps) {
  const { bookId = '' } = useParams()
  const { books, error: booksError } = useClubBooks(services, club.clubId)
  const { items: allEntries, error: entriesError } = useReadingHistory(services, club.clubId)
  const members = useClubMembers(services, club.clubId)
  const clubDoc = useClubDoc(services, club.clubId)
  const confirm = useConfirm()
  const canManage = canManageClub(club)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const book = books?.find((entry) => entry.id === bookId)
  const entries = useMemo(() => (allEntries ?? [])
    .filter((entry) => entry.bookId === bookId)
    .sort((left, right) => (right.readAt?.toMillis() ?? 0) - (left.readAt?.toMillis() ?? 0)), [allEntries, bookId])

  const backLink = <Link className="bk-back-link" to="/books"><Icon name="arrowLeft" size={16} /> Back to books</Link>

  if (books === null) return <p role="status" className="bk bk-loading">Loading the book…</p>
  if (!book) {
    return (
      <div className="page-stack bk">
        <p className="auth-error" role="alert">{booksError ?? 'We couldn’t find that book. It may have been removed.'}</p>
        {backLink}
      </div>
    )
  }

  const isCurrent = clubDoc?.currentBookId === book.id
  const currentTitle = clubDoc?.currentBookId ? books.find((entry) => entry.id === clubDoc.currentBookId)?.title : undefined
  const canEdit = canManage || book.createdBy === currentUid
  const facts = [bookYear(book.publishedDate), book.pageCount ? `${book.pageCount} pages` : '', book.publisher ?? ''].filter(Boolean)

  async function setAsCurrent(target: ClubBook) {
    if (currentTitle && !(await confirm({
      title: 'Change the current read?',
      message: `Your club is reading “${currentTitle}”. Switch to “${target.title}” instead?`,
      confirmLabel: 'Yes, switch',
    }))) return
    setBusy(true)
    setActionError(null)
    try {
      await callFunction(services, 'updateClub', { clubId: club.clubId, currentBookId: target.id })
    } catch (cause) {
      setActionError(friendlyError(cause, 'We couldn’t update the current read. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page-stack bk bk-detail">
      {backLink}
      <header className="list-card bk-detail-header">
        <BookCover book={book} size="lg" />
        <div className="bk-detail-copy">
          {isCurrent && <span className="chip chip-peach"><Icon name="bookOpen" size={14} /> Currently reading</span>}
          <h1>{book.title}</h1>
          {book.subtitle && <p className="bk-detail-subtitle">{book.subtitle}</p>}
          <p className="bk-detail-authors">by {book.authors.join(', ') || 'Unknown author'}</p>
          {facts.length > 0 && <p className="bk-quiet">{facts.join(' · ')}</p>}
          {book.categories && book.categories.length > 0 && (
            <ul className="chip-list" aria-label="Genres">
              {book.categories.slice(0, 6).map((category) => <li className="chip" key={category}>{category}</li>)}
            </ul>
          )}
          <div className="bk-inline-actions">
            {canManage && !isCurrent && (
              <button className="button button-primary" type="button" disabled={busy} onClick={() => void setAsCurrent(book)}>{busy ? 'Saving…' : 'Set as current read'}</button>
            )}
            {canManage && isCurrent && (
              <Link className="button button-outline" to={`/reading-history/new?bookId=${encodeURIComponent(book.id)}&finished=1`}><Icon name="check" size={16} /> Finished — add to books we’ve read</Link>
            )}
            {canEdit && <Link className="bk-link-button" to={`/books/${book.id}/edit`}><Icon name="edit" size={16} /> Edit book details</Link>}
          </div>
          {actionError && <p className="auth-error" role="alert">{actionError}</p>}
        </div>
      </header>

      {book.description && (
        <section className="list-card bk-section" aria-labelledby="about-heading">
          <h2 id="about-heading">About this book</h2>
          <Description text={book.description} />
        </section>
      )}

      {entriesError ? <p className="auth-error" role="alert">{entriesError}</p> : allEntries === null
        ? <p className="bk-loading" role="status">Loading your club’s notes…</p>
        : <ReadHistory entries={entries} book={book} canManage={canManage} />}

      <ReviewSection services={services} clubId={club.clubId} bookId={book.id} bookTitle={book.title} currentUid={currentUid} members={members} />
      <CommentThread services={services} club={club} currentUid={currentUid} target={`books/${book.id}`} title="Talk about it" placeholder="What are you thinking so far?" />
      <FindACopy book={book} />
      <DiscussionQuestions services={services} clubId={club.clubId} book={book} />
    </div>
  )
}
