import { useMemo, useState } from 'react'
import type { Timestamp } from 'firebase/firestore'
import { Link } from 'react-router-dom'
import { memberName, useClubMembers } from '../lib/club'
import { useClubCollection } from '../lib/useCollection'
import { buildYearReview, type ReviewBook } from '../lib/yearReview'
import { Icon } from '../ui/Icon'
import type { PageProps } from './types'

type EntryDoc = { id: string; bookId: string; readAt?: Timestamp }
type RatingDoc = { id: string; bookId: string; rating: number }
type EventDoc = { id: string; startsAt?: Timestamp; status: string; hostUid?: string }
type IdeaDoc = { id: string; recommendedBy: string; createdAt?: Timestamp }

export function YearInReviewPage({ services, club }: PageProps) {
  const thisYear = new Date().getFullYear()
  const [year, setYear] = useState(thisYear)
  const members = useClubMembers(services, club.clubId)
  const books = useClubCollection<ReviewBook>(services, club.clubId, 'books')
  const entries = useClubCollection<EntryDoc>(services, club.clubId, 'readingHistory')
  const ratings = useClubCollection<RatingDoc>(services, club.clubId, 'reviews')
  const events = useClubCollection<EventDoc>(services, club.clubId, 'events')
  const ideas = useClubCollection<IdeaDoc>(services, club.clubId, 'recommendations')
  const loading = !books || !entries || !ratings || !events || !ideas

  const review = useMemo(() => loading ? null : buildYearReview(year, {
    books,
    entries: entries.map((entry) => ({ bookId: entry.bookId, readAt: entry.readAt?.toDate() })),
    ratings,
    events: events.filter((event) => event.startsAt).map((event) => ({ startsAt: event.startsAt!.toDate(), status: event.status, hostUid: event.hostUid })),
    ideas: ideas.map((idea) => ({ recommendedBy: idea.recommendedBy, createdAt: idea.createdAt?.toDate() })),
  }), [books, entries, events, ideas, loading, ratings, year])

  const years = useMemo(() => {
    const found = new Set<number>([thisYear])
    entries?.forEach((entry) => { if (entry.readAt) found.add(entry.readAt.toDate().getUTCFullYear()) })
    return [...found].sort((a, b) => b - a)
  }, [entries, thisYear])

  return (
    <div className="page-stack year-review">
      <div className="page-header">
        <div>
          <p className="eyebrow">LOOKING BACK</p>
          <h1>{club.clubName} in {year}</h1>
          <p className="page-intro">A keepsake of the year’s reading — lovely to share at your last gathering of the year.</p>
        </div>
        <div className="button-row no-print">
          {years.length > 1 && (
            <select aria-label="Choose a year" className="inline-select" value={year} onChange={(event) => setYear(Number(event.target.value))}>
              {years.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          )}
          <button className="button button-outline" type="button" onClick={() => window.print()}><Icon name="download" size={16} /> Print or save</button>
        </div>
      </div>

      {!review ? <p className="field-help" role="status">Adding up your year…</p> : review.booksRead.length === 0 && review.gatherings === 0 ? (
        <section className="list-card empty-state-card">
          <div className="empty-illustration" aria-hidden="true"><Icon name="chart" size={26} /></div>
          <h2>Nothing recorded for {year} yet.</h2>
          <p>Add the books you’ve read together and this page fills itself in.</p>
          <Link className="button button-primary" to="/books">Go to books</Link>
        </section>
      ) : (
        <>
          <section className="review-stats" aria-label={`${year} in numbers`}>
            <div className="review-stat"><strong>{review.booksRead.length}</strong><span>{review.booksRead.length === 1 ? 'book read together' : 'books read together'}</span></div>
            {review.pagesRead > 0 && <div className="review-stat"><strong>{review.pagesRead.toLocaleString()}</strong><span>pages</span></div>}
            <div className="review-stat"><strong>{review.gatherings}</strong><span>{review.gatherings === 1 ? 'gathering' : 'gatherings'}</span></div>
            <div className="review-stat"><strong>{review.ideasShared}</strong><span>{review.ideasShared === 1 ? 'book idea shared' : 'book ideas shared'}</span></div>
          </section>

          <section className="review-highlights">
            {review.topRated && (
              <article className="list-card review-highlight">
                <p className="eyebrow">CLUB FAVORITE</p>
                <h2>{review.topRated.book.title}</h2>
                <p>{review.topRated.book.authors.join(', ')}</p>
                <p className="review-rating"><Icon name="star" size={18} filled /> {review.topRated.average.toFixed(1)} from {review.topRated.count} {review.topRated.count === 1 ? 'rating' : 'ratings'}</p>
              </article>
            )}
            {review.topGenres.length > 0 && (
              <article className="list-card review-highlight">
                <p className="eyebrow">WHAT WE READ MOST</p>
                <h2>{review.topGenres[0]}</h2>
                {review.topGenres.length > 1 && <p>Then {review.topGenres.slice(1).join(' and ')}</p>}
              </article>
            )}
            {review.topSuggester && (
              <article className="list-card review-highlight">
                <p className="eyebrow">IDEA CHAMPION</p>
                <h2>{memberName(members, review.topSuggester.uid, 'A member')}</h2>
                <p>Suggested {review.topSuggester.count} {review.topSuggester.count === 1 ? 'book' : 'books'}</p>
              </article>
            )}
            {review.topHost && (
              <article className="list-card review-highlight">
                <p className="eyebrow">HOST WITH THE MOST</p>
                <h2>{memberName(members, review.topHost.uid, 'A member')}</h2>
                <p>Hosted {review.topHost.count} {review.topHost.count === 1 ? 'gathering' : 'gatherings'}</p>
              </article>
            )}
          </section>

          {review.booksRead.length > 0 && (
            <section className="list-card">
              <div className="list-card-heading"><h2>Our {year} bookshelf</h2></div>
              <ol className="review-shelf">
                {review.booksRead.map((book) => (
                  <li key={book.id}>
                    {book.coverURL ? <img src={book.coverURL} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="review-cover" aria-hidden="true">{book.title.slice(0, 1)}</span>}
                    <Link to={`/books/${book.id}`}>{book.title}</Link>
                    <small>{book.authors.join(', ')}</small>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>
      )}
    </div>
  )
}
