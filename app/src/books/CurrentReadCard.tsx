import { Link } from 'react-router-dom'
import { Icon } from '../ui/Icon'
import { describeBookBrief, type ClubBook } from '../lib/books'
import { BookCover } from './BookCover'

/** The "Currently reading" card at the top of the Books page. */
export function CurrentReadCard({
  loading,
  book,
  missing,
  canManage,
  busy,
  onPickBook,
  onClear,
}: {
  loading: boolean
  book: ClubBook | undefined
  /** A current read is set but the book itself is gone. */
  missing: boolean
  canManage: boolean
  busy: boolean
  onPickBook: () => void
  onClear: () => void
}) {
  if (loading) {
    return <section className="bk-hero bk-hero-loading" aria-busy="true"><p role="status">Loading what your club is reading…</p></section>
  }

  if (!book) {
    return (
      <section className="bk-hero bk-hero-empty" aria-labelledby="current-read-heading">
        <div className="bk-hero-icon" aria-hidden="true"><Icon name="bookOpen" size={28} /></div>
        <div className="bk-hero-copy">
          <p className="bk-hero-eyebrow">Currently reading</p>
          <h2 id="current-read-heading">{missing ? 'The current read is no longer in your list' : 'No current read yet'}</h2>
          {canManage ? (
            <>
              <p>Let everyone know what the club is reading now. Choose “Set as current read” on any saved book.</p>
              <div className="bk-inline-actions">
                <button className="button button-primary" type="button" onClick={onPickBook}>Pick the current read</button>
                {missing && <button className="button button-outline" type="button" disabled={busy} onClick={onClear}>Clear it</button>}
              </div>
            </>
          ) : (
            <p>When a club admin picks the book you’re reading together, it will show up here.</p>
          )}
        </div>
      </section>
    )
  }

  return (
    <section className="bk-hero" aria-labelledby="current-read-heading">
      <Link className="bk-hero-cover" to={`/books/${book.id}`} tabIndex={-1} aria-hidden="true"><BookCover book={book} size="lg" /></Link>
      <div className="bk-hero-copy">
        <p className="bk-hero-eyebrow"><Icon name="bookOpen" size={16} /> Currently reading</p>
        <h2 id="current-read-heading"><Link className="bk-title-link" to={`/books/${book.id}`}>{book.title}</Link></h2>
        <p>{describeBookBrief(book)}</p>
        <div className="bk-inline-actions">
          <Link className="button button-soft" to={`/books/${book.id}`}>See the book <Icon name="arrowRight" size={16} /></Link>
          {canManage && (
            <Link className="button button-outline" to={`/reading-history/new?bookId=${encodeURIComponent(book.id)}&finished=1`}>
              <Icon name="check" size={16} /> Finished — add to books we’ve read
            </Link>
          )}
        </div>
      </div>
    </section>
  )
}
