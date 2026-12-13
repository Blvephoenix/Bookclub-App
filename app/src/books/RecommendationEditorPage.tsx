import { useEffect, useState, type FormEvent } from 'react'
import { addDoc, collection, deleteField, doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Icon } from '../ui/Icon'
import { canManageClub, friendlyError } from '../lib/club'
import { sortBooksByTitle } from '../lib/books'
import { BookCover, BookSummary } from './BookCover'
import { BookSelector } from './BookSelector'
import {
  noBookChoice,
  recommendationLabels,
  recommendationStatuses,
  resolveBookChoice,
  useClubBooks,
  type BookChoice,
  type BooksPageProps,
  type RecommendationStatus,
} from './data'

const NOTE_LIMIT = 2000

export function RecommendationEditorPage({ services, club, currentUid }: BooksPageProps) {
  const { recommendationId } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { books, error: booksError } = useClubBooks(services, club.clubId)
  const canManage = canManageClub(club)
  const [loading, setLoading] = useState(Boolean(recommendationId))
  const [notFound, setNotFound] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [choice, setChoice] = useState<BookChoice>(noBookChoice)
  const [bookId, setBookId] = useState('')
  const [note, setNote] = useState('')
  const [status, setStatus] = useState<RecommendationStatus>('suggested')
  const [originalStatus, setOriginalStatus] = useState<RecommendationStatus>('suggested')
  const [recommendedBy, setRecommendedBy] = useState('')
  const existingBook = books?.find((book) => book.id === bookId)

  useEffect(() => {
    if (!recommendationId) return
    return onSnapshot(doc(services.firestore, 'clubs', club.clubId, 'recommendations', recommendationId), (snapshot) => {
      if (!snapshot.exists()) {
        setNotFound(true)
        setLoading(false)
        return
      }
      if (snapshot.metadata.hasPendingWrites) return
      const data = snapshot.data()
      const savedStatus: RecommendationStatus = recommendationStatuses.includes(data.status) ? data.status : 'suggested'
      setBookId(typeof data.bookId === 'string' ? data.bookId : '')
      setNote(typeof data.note === 'string' ? data.note : '')
      setStatus(savedStatus)
      setOriginalStatus(savedStatus)
      setRecommendedBy(typeof data.recommendedBy === 'string' ? data.recommendedBy : '')
      setLoading(false)
    }, () => {
      setNotFound(true)
      setLoading(false)
    })
  }, [club.clubId, recommendationId, services.firestore])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const trimmedNote = note.trim()
      if (trimmedNote.length > NOTE_LIMIT) throw new Error('Please keep your note to 2,000 characters or fewer.')
      if (recommendationId) {
        const payload: Record<string, unknown> = {
          note: trimmedNote || deleteField(),
          updatedAt: serverTimestamp(),
        }
        if (canManage && status !== originalStatus) {
          payload.status = status
          payload.statusUpdatedBy = currentUid
        }
        await updateDoc(doc(services.firestore, 'clubs', club.clubId, 'recommendations', recommendationId), payload)
      } else {
        const chosenBookId = await resolveBookChoice(services, club.clubId, currentUid, books ?? [], choice)
        // Keep the saved book selected so a retry after an error cannot save it twice.
        if (choice.kind === 'new') setChoice({ kind: 'saved', bookId: chosenBookId })
        await addDoc(collection(services.firestore, 'clubs', club.clubId, 'recommendations'), {
          bookId: chosenBookId,
          recommendedBy: currentUid,
          ...(trimmedNote ? { note: trimmedNote } : {}),
          status: 'suggested',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      }
      navigate('/recommendations')
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t save your book idea. Please check the details and try again.'))
    } finally {
      setSaving(false)
    }
  }

  const backLink = <Link className="bk-back-link" to="/recommendations"><Icon name="arrowLeft" size={16} /> Back to book ideas</Link>

  if (loading || books === null) return <p role="status" className="bk bk-loading">Loading…</p>
  if (notFound) return <div className="page-stack bk"><p className="auth-error" role="alert">We couldn’t find that book idea. It may have been removed.</p>{backLink}</div>
  if (recommendationId && recommendedBy !== currentUid && !canManage) {
    return <div className="page-stack bk"><p className="auth-error" role="alert">Only the member who suggested this book or a club admin can change it.</p>{backLink}</div>
  }

  return (
    <div className="page-stack narrow-page bk">
      {backLink}
      <div className="page-header">
        <div>
          <p className="eyebrow">{recommendationId ? 'REFINE THE IDEA' : 'ADD TO THE PILE'}</p>
          <h1>{recommendationId ? 'Edit book idea' : 'Suggest a book'}</h1>
          <p className="page-intro">{recommendationId ? 'Update your note for the club.' : 'Start typing and pick the book from the list. Then tell the club why you’d like to read it.'}</p>
        </div>
      </div>
      <form className="form-card" onSubmit={(event) => void handleSubmit(event)}>
        {recommendationId ? (
          <div className="bk-chosen">
            <BookCover book={existingBook} size="md" />
            <div className="bk-chosen-copy">
              {existingBook ? <BookSummary book={existingBook} to={`/books/${existingBook.id}`} /> : <p className="field-help">This book is no longer in your club’s saved books.</p>}
            </div>
          </div>
        ) : (
          <BookSelector idPrefix="recommendation" books={sortBooksByTitle(books)} choice={choice} onChoiceChange={setChoice} initialQuery={searchParams.get('q') ?? ''} />
        )}
        <div>
          <label htmlFor="recommendation-note">Why this book? <span className="optional-label">Optional</span></label>
          <textarea id="recommendation-note" rows={4} maxLength={NOTE_LIMIT} value={note} onChange={(event) => setNote(event.target.value)} placeholder="A reason, a memory, or why it would suit the club" />
        </div>
        {recommendationId && canManage && (
          <div>
            <label htmlFor="recommendation-status">Status</label>
            <select id="recommendation-status" value={status} onChange={(event) => setStatus(event.target.value as RecommendationStatus)}>
              {recommendationStatuses.map((option) => <option key={option} value={option}>{recommendationLabels[option]}</option>)}
            </select>
          </div>
        )}
        {booksError && <p className="auth-error" role="alert">{booksError}</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="bk-form-actions">
          <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : recommendationId ? 'Save changes' : 'Suggest this book'}</button>
          <Link className="button button-outline" to="/recommendations">Cancel</Link>
        </div>
      </form>
    </div>
  )
}
