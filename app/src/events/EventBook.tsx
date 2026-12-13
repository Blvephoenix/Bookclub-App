import { Link } from 'react-router-dom'
import type { FirebaseServices } from '../lib/firebase/client'
import { Icon } from '../ui/Icon'
import { useClubBook } from './data'

/** The book being discussed, linking to its page. Renders nothing if the book was removed. */
export function EventBook({ services, clubId, bookId }: { services: FirebaseServices; clubId: string; bookId: string }) {
  const { book, loaded } = useClubBook(services, clubId, bookId)
  if (!loaded) return <p className="ev-muted" role="status">Loading the book…</p>
  if (!book) return null
  return (
    <Link className="ev-book" to={`/books/${book.id}`}>
      {book.coverURL
        ? <img className="ev-book-cover" src={book.coverURL} alt="" loading="lazy" />
        : <span className="ev-book-cover ev-book-cover-empty" aria-hidden="true"><Icon name="book" size={22} /></span>}
      <span className="ev-book-text">
        <span className="ev-label">We’re discussing</span>
        <span className="ev-book-title">{book.title}</span>
        {book.authors.length > 0 && <span className="ev-book-author">by {book.authors.join(', ')}</span>}
      </span>
      <Icon name="chevronRight" size={20} />
    </Link>
  )
}
