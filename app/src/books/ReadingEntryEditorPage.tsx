import { useEffect, useState, type FormEvent } from 'react'
import { addDoc, collection, deleteDoc, deleteField, doc, onSnapshot, serverTimestamp, Timestamp, updateDoc } from 'firebase/firestore'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Icon } from '../ui/Icon'
import { useConfirm } from '../ui/confirm'
import { callFunction, canManageClub, friendlyError, useClubDoc } from '../lib/club'
import { dateToReadMonth, readMonthToDate, sortBooksByTitle } from '../lib/books'
import { formatEventDatePart } from '../lib/events'
import { BookSelector } from './BookSelector'
import { noBookChoice, resolveBookChoice, useClubBooks, useClubEvents, type BookChoice, type BooksPageProps } from './data'

const optional = <span className="optional-label">Optional</span>

export function ReadingEntryEditorPage({ services, club, currentUid }: BooksPageProps) {
  const { entryId } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const { books, error: booksError } = useClubBooks(services, club.clubId)
  const events = useClubEvents(services, club.clubId)
  const clubDoc = useClubDoc(services, club.clubId)
  const canManage = canManageClub(club)
  const prefillBookId = entryId ? '' : searchParams.get('bookId') ?? ''
  const finishing = !entryId && searchParams.get('finished') === '1'
  const [loading, setLoading] = useState(Boolean(entryId))
  const [notFound, setNotFound] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [choice, setChoice] = useState<BookChoice>(prefillBookId ? { kind: 'saved', bookId: prefillBookId } : noBookChoice)
  const [readMonth, setReadMonth] = useState(() => (finishing ? dateToReadMonth(new Date()) : ''))
  const [discussionEventId, setDiscussionEventId] = useState('')
  const [clubRating, setClubRating] = useState('')
  const [clubNotes, setClubNotes] = useState('')
  const [clearCurrent, setClearCurrent] = useState(true)

  useEffect(() => {
    if (!entryId) return
    return onSnapshot(doc(services.firestore, 'clubs', club.clubId, 'readingHistory', entryId), (snapshot) => {
      if (!snapshot.exists()) {
        setNotFound(true)
        setLoading(false)
        return
      }
      // Local edits echo back through this listener; only fill the form the first time.
      if (snapshot.metadata.hasPendingWrites) return
      const data = snapshot.data()
      setChoice(typeof data.bookId === 'string' && data.bookId ? { kind: 'saved', bookId: data.bookId } : noBookChoice)
      setReadMonth(data.readAt instanceof Timestamp ? dateToReadMonth(data.readAt.toDate()) : '')
      setDiscussionEventId(typeof data.discussionEventId === 'string' ? data.discussionEventId : '')
      setClubRating(typeof data.clubRating === 'number' ? String(data.clubRating) : '')
      setClubNotes(typeof data.clubNotes === 'string' ? data.clubNotes : '')
      setLoading(false)
    }, () => {
      setNotFound(true)
      setLoading(false)
    })
  }, [club.clubId, entryId, services.firestore])

  const chosenIsCurrentRead = choice.kind === 'saved' && Boolean(clubDoc?.currentBookId) && choice.bookId === clubDoc?.currentBookId

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const bookId = await resolveBookChoice(services, club.clubId, currentUid, books ?? [], choice)
      // Keep the saved book selected so a retry after an error cannot save it twice.
      if (choice.kind === 'new') setChoice({ kind: 'saved', bookId })
      const readAt = readMonth ? Timestamp.fromDate(readMonthToDate(readMonth)) : undefined
      const rating = clubRating ? Number(clubRating) : undefined
      if (rating !== undefined && (!Number.isInteger(rating) || rating < 1 || rating > 5)) throw new Error('Choose a rating between 1 and 5.')
      const notes = clubNotes.trim()
      if (notes.length > 4000) throw new Error('Please keep the club’s notes to 4,000 characters or fewer.')

      if (entryId) {
        await updateDoc(doc(services.firestore, 'clubs', club.clubId, 'readingHistory', entryId), {
          bookId,
          readAt: readAt ?? deleteField(),
          discussionEventId: discussionEventId || deleteField(),
          clubRating: rating ?? deleteField(),
          clubNotes: notes || deleteField(),
          updatedAt: serverTimestamp(),
        })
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
        if (clearCurrent && clubDoc?.currentBookId === bookId) {
          // The entry is already saved; if this fails an admin can still clear the current read from the Books page.
          await callFunction(services, 'updateClub', { clubId: club.clubId, currentBookId: null }).catch(() => undefined)
        }
      }
      navigate('/books')
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t save this. Please check the details and try again.'))
    } finally {
      setSaving(false)
    }
  }

  async function removeEntry() {
    if (!entryId) return
    const ok = await confirm({
      title: 'Remove this from books we’ve read?',
      message: 'The date and club notes will be deleted. The book itself and members’ ratings stay saved.',
      confirmLabel: 'Remove',
      danger: true,
    })
    if (!ok) return
    setSaving(true)
    setError(null)
    try {
      await deleteDoc(doc(services.firestore, 'clubs', club.clubId, 'readingHistory', entryId))
      navigate('/books')
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t remove this entry. Please try again.'))
      setSaving(false)
    }
  }

  const backLink = <Link className="bk-back-link" to="/books"><Icon name="arrowLeft" size={16} /> Back to books</Link>

  if (!canManage) return <div className="page-stack bk"><p className="auth-error" role="alert">Only a club admin can add or change the books your club has read.</p>{backLink}</div>
  if (loading || books === null) return <p role="status" className="bk bk-loading">Loading…</p>
  if (notFound) return <div className="page-stack bk"><p className="auth-error" role="alert">We couldn’t find that entry. It may have been removed.</p>{backLink}</div>

  return (
    <div className="page-stack narrow-page bk">
      {backLink}
      <div className="page-header">
        <div>
          <p className="eyebrow">{entryId ? 'UPDATE THE SHELF' : 'ADD TO THE SHELF'}</p>
          <h1>{entryId ? 'Edit a book we’ve read' : 'Add a book we’ve read'}</h1>
          <p className="page-intro">{finishing ? 'Nicely done! Note when you finished and anything the club wants to remember.' : 'Find the book, then note when you read it and what the club thought.'}</p>
        </div>
      </div>
      <form className="form-card" onSubmit={(event) => void handleSubmit(event)}>
        <BookSelector idPrefix="reading" books={sortBooksByTitle(books)} choice={choice} onChoiceChange={setChoice} />
        <div className="bk-form-grid">
          <div>
            <label htmlFor="reading-month">Month read {optional}</label>
            <input id="reading-month" type="month" value={readMonth} onChange={(event) => setReadMonth(event.target.value)} />
          </div>
          <div>
            <label htmlFor="reading-event">Meeting where you discussed it {optional}</label>
            <select id="reading-event" value={discussionEventId} onChange={(event) => setDiscussionEventId(event.target.value)}>
              <option value="">Not linked to a meeting</option>
              {events.map((event) => (
                <option key={event.id} value={event.id}>{event.title} · {formatEventDatePart(event.startsAt.toDate(), event.timezone, 'date')}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="reading-notes">Club notes {optional}</label>
          <textarea id="reading-notes" rows={4} maxLength={4000} value={clubNotes} onChange={(event) => setClubNotes(event.target.value)} placeholder="What did the club think? Any favorite moments from the discussion?" />
        </div>
        <div>
          <label htmlFor="reading-rating">Overall club rating {optional}</label>
          <select id="reading-rating" value={clubRating} onChange={(event) => setClubRating(event.target.value)} aria-describedby="reading-rating-help">
            <option value="">No overall rating</option>
            {[1, 2, 3, 4, 5].map((rating) => <option key={rating} value={rating}>{rating} out of 5</option>)}
          </select>
          <p className="field-help" id="reading-rating-help">Members can each give their own stars on the book’s page. Once they do, their average is shown instead of this.</p>
        </div>
        {!entryId && chosenIsCurrentRead && (
          <label className="bk-check">
            <input type="checkbox" checked={clearCurrent} onChange={(event) => setClearCurrent(event.target.checked)} />
            <span>We’ve finished this book — take it down as our current read</span>
          </label>
        )}
        {booksError && <p className="auth-error" role="alert">{booksError}</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="bk-form-actions">
          <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : entryId ? 'Save changes' : 'Add to books we’ve read'}</button>
          <Link className="button button-outline" to="/books">Cancel</Link>
          {entryId && <button className="button bk-button-quiet-danger" type="button" disabled={saving} onClick={() => void removeEntry()}><Icon name="trash" size={16} /> Remove entry</button>}
        </div>
      </form>
    </div>
  )
}
