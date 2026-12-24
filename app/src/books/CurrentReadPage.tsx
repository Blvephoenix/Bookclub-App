import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon } from '../ui/Icon'
import { callFunction, canManageClub, friendlyError } from '../lib/club'
import { sortBooksByTitle } from '../lib/books'
import { BookSelector } from './BookSelector'
import { noBookChoice, resolveBookChoice, useClubBooks, type BookChoice, type BooksPageProps } from './data'

/** Find any book and make it what the club is reading now, in one step. */
export function CurrentReadPage({ services, club, currentUid }: BooksPageProps) {
  const navigate = useNavigate()
  const { books, error: booksError } = useClubBooks(services, club.clubId)
  const [choice, setChoice] = useState<BookChoice>(noBookChoice)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const backLink = <Link className="bk-back-link" to="/books"><Icon name="arrowLeft" size={16} /> Back to books</Link>

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const bookId = await resolveBookChoice(services, club.clubId, currentUid, books ?? [], choice)
      // Keep the saved book selected so a retry after an error cannot save it twice.
      if (choice.kind === 'new') setChoice({ kind: 'saved', bookId })
      await callFunction(services, 'updateClub', { clubId: club.clubId, currentBookId: bookId })
      navigate('/books')
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t set the current read. Please try again.'))
      setSaving(false)
    }
  }

  if (!canManageClub(club)) return <div className="page-stack bk"><p className="auth-error" role="alert">Only the club’s organizers can choose the current read.</p>{backLink}</div>
  if (books === null) return <p role="status" className="bk bk-loading">Loading…</p>

  return (
    <div className="page-stack narrow-page bk">
      {backLink}
      <div className="page-header">
        <div>
          <p className="eyebrow">CURRENTLY READING</p>
          <h1>What are you reading?</h1>
          <p className="page-intro">Find the book {club.clubName} is reading now. It shows up on everyone’s home page.</p>
        </div>
      </div>
      <form className="form-card" onSubmit={(event) => void handleSubmit(event)}>
        <BookSelector idPrefix="current" books={sortBooksByTitle(books)} choice={choice} onChoiceChange={setChoice} />
        {booksError && <p className="auth-error" role="alert">{booksError}</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="bk-form-actions">
          <button className="button button-primary" type="submit" disabled={saving || choice.kind === 'none'}>{saving ? 'Saving…' : 'Make this our current read'}</button>
          <Link className="button button-outline" to="/books">Cancel</Link>
        </div>
      </form>
    </div>
  )
}
