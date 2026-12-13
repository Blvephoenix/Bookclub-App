import { useState } from 'react'
import { Link } from 'react-router-dom'
import { bookInitials, describeBookBrief, type BookMetadata } from '../lib/books'

type CoverSize = 'sm' | 'md' | 'lg'

/** A book cover, or a tidy placeholder with the title's initials when there is no picture (or it fails to load). */
export function BookCover({ book, size = 'sm' }: { book: Pick<BookMetadata, 'title' | 'coverURL'> | null | undefined; size?: CoverSize }) {
  const [failedURL, setFailedURL] = useState('')
  const coverURL = book?.coverURL
  if (book && coverURL && failedURL !== coverURL) {
    return (
      <img
        className={`bk-cover bk-cover-${size}`}
        src={coverURL}
        alt={`Cover of ${book.title}`}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailedURL(coverURL)}
      />
    )
  }
  return <div className={`bk-cover bk-cover-${size} bk-cover-blank`} aria-hidden="true">{book ? bookInitials(book.title) : '?'}</div>
}

/** Title and "author · year" line. With `to`, the title links to the book's page. */
export function BookSummary({ book, to }: { book: Pick<BookMetadata, 'title' | 'authors' | 'publishedDate'>; to?: string }) {
  return (
    <div className="bk-summary">
      {to ? <Link className="bk-title-link" to={to}>{book.title}</Link> : <strong>{book.title}</strong>}
      <span>{describeBookBrief(book)}</span>
    </div>
  )
}
