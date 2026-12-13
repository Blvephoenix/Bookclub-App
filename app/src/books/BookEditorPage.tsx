import { useEffect, useState, type FormEvent } from 'react'
import { doc, onSnapshot, updateDoc } from 'firebase/firestore'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../ui/Icon'
import { canManageClub, friendlyError } from '../lib/club'
import { bookFormFromBook, emptyBookForm, findPossibleDuplicates, normalizeBookForm, type BookFormValues, type ClubBook } from '../lib/books'
import { BookDetailsFields, DuplicateWarning } from './BookDetailsFields'
import { bookUpdatePayload, useClubBooks, type BooksPageProps } from './data'

export function BookEditorPage({ services, club, currentUid }: BooksPageProps) {
  const { bookId } = useParams()
  const navigate = useNavigate()
  const { books } = useClubBooks(services, club.clubId)
  const [draft, setDraft] = useState<BookFormValues>(emptyBookForm())
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [allowDuplicate, setAllowDuplicate] = useState(false)
  const [createdBy, setCreatedBy] = useState('')
  const canEdit = canManageClub(club) || (createdBy !== '' && createdBy === currentUid)
  const bookPath = bookId ? `/books/${bookId}` : '/books'

  useEffect(() => {
    if (!bookId) return
    return onSnapshot(doc(services.firestore, 'clubs', club.clubId, 'books', bookId), (snapshot) => {
      if (!snapshot.exists()) {
        setNotFound(true)
        setLoading(false)
        return
      }
      if (snapshot.metadata.hasPendingWrites) return
      const book = { id: snapshot.id, ...snapshot.data() } as ClubBook
      setDraft(bookFormFromBook({ ...book, authors: Array.isArray(book.authors) ? book.authors : [] }))
      setCreatedBy(typeof book.createdBy === 'string' ? book.createdBy : '')
      setLoading(false)
    }, () => {
      setNotFound(true)
      setLoading(false)
    })
  }, [bookId, club.clubId, services.firestore])

  let duplicates: ClubBook[] = []
  try {
    duplicates = findPossibleDuplicates(books ?? [], normalizeBookForm(draft), bookId)
  } catch {
    duplicates = []
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!bookId) return
    setSaving(true)
    setError(null)
    try {
      const details = normalizeBookForm(draft)
      if (findPossibleDuplicates(books ?? [], details, bookId).length > 0 && !allowDuplicate) {
        throw new Error('Your club already has a book with this title and author. Tick the box below if this one really is different.')
      }
      await updateDoc(doc(services.firestore, 'clubs', club.clubId, 'books', bookId), bookUpdatePayload(details))
      navigate(bookPath)
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t save the book’s details. Please check them and try again.'))
    } finally {
      setSaving(false)
    }
  }

  const backLink = <Link className="bk-back-link" to={notFound ? '/books' : bookPath}><Icon name="arrowLeft" size={16} /> {notFound ? 'Back to books' : 'Back to the book'}</Link>

  if (loading || books === null) return <p role="status" className="bk bk-loading">Loading the book…</p>
  if (!bookId || notFound) return <div className="page-stack bk"><p className="auth-error" role="alert">We couldn’t find that book. It may have been removed.</p>{backLink}</div>
  if (!canEdit) return <div className="page-stack bk"><p className="auth-error" role="alert">Only a club admin or the member who added this book can change its details.</p>{backLink}</div>

  return (
    <div className="page-stack narrow-page bk">
      {backLink}
      <div className="page-header">
        <div>
          <p className="eyebrow">KEEP THINGS TIDY</p>
          <h1>Edit book details</h1>
          <p className="page-intro">Fix a typo, add a cover picture, or fill in anything that’s missing. Your club’s notes and ratings aren’t affected.</p>
        </div>
      </div>
      <form className="form-card" onSubmit={(event) => void handleSubmit(event)}>
        <BookDetailsFields idPrefix="edit-book" draft={draft} onChange={setDraft} showAll />
        <DuplicateWarning duplicates={duplicates} allowDuplicate={allowDuplicate} onAllowDuplicateChange={setAllowDuplicate} />
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="bk-form-actions">
          <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save book details'}</button>
          <Link className="button button-outline" to={bookPath}>Cancel</Link>
        </div>
      </form>
    </div>
  )
}
