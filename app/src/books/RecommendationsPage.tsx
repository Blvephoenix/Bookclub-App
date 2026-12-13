import { useMemo, useState } from 'react'
import { deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore'
import { Link } from 'react-router-dom'
import { Icon } from '../ui/Icon'
import { AiAssist } from '../ui/AiAssist'
import { useConfirm } from '../ui/confirm'
import { canManageClub, friendlyError, memberName, useClubDoc, useClubMembers } from '../lib/club'
import { matchesBookQuery } from '../lib/books'
import { BookCover, BookSummary } from './BookCover'
import { PollSection } from './PollSection'
import {
  recommendationLabels,
  recommendationStatuses,
  useClubBooks,
  useRecommendations,
  type BooksPageProps,
  type Recommendation,
  type RecommendationStatus,
} from './data'

export function RecommendationsPage({ services, club, currentUid }: BooksPageProps) {
  const { books, error: booksError } = useClubBooks(services, club.clubId)
  const { items: recommendations, error: loadError } = useRecommendations(services, club.clubId)
  const members = useClubMembers(services, club.clubId)
  const clubDoc = useClubDoc(services, club.clubId)
  const confirm = useConfirm()
  const canManage = canManageClub(club)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | RecommendationStatus>('all')
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState<string | null>(null)

  const bookMap = useMemo(() => new Map((books ?? []).map((book) => [book.id, book])), [books])
  const visible = useMemo(() => (recommendations ?? [])
    .filter((idea) => statusFilter === 'all' || idea.status === statusFilter)
    .filter((idea) => {
      const book = bookMap.get(idea.bookId)
      const needle = search.trim().toLocaleLowerCase()
      if (!needle) return true
      return (book ? matchesBookQuery(book, search) : false) || (idea.note ?? '').toLocaleLowerCase().includes(needle)
    })
    .sort((left, right) => recommendationStatuses.indexOf(left.status) - recommendationStatuses.indexOf(right.status)
      || (bookMap.get(left.bookId)?.title ?? '').localeCompare(bookMap.get(right.bookId)?.title ?? '')), [bookMap, recommendations, search, statusFilter])

  async function updateStatus(idea: Recommendation, status: RecommendationStatus) {
    setBusyId(idea.id)
    setError(null)
    try {
      await updateDoc(doc(services.firestore, 'clubs', club.clubId, 'recommendations', idea.id), {
        status,
        statusUpdatedBy: currentUid,
        updatedAt: serverTimestamp(),
      })
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t update that idea. Please try again.'))
    } finally {
      setBusyId('')
    }
  }

  async function removeIdea(idea: Recommendation) {
    const title = bookMap.get(idea.bookId)?.title
    const ok = await confirm({
      title: title ? `Remove “${title}” from book ideas?` : 'Remove this book idea?',
      message: 'The suggestion and its note will be deleted. The book itself stays in your club’s saved books.',
      confirmLabel: 'Remove',
      danger: true,
    })
    if (!ok) return
    setBusyId(idea.id)
    setError(null)
    try {
      await deleteDoc(doc(services.firestore, 'clubs', club.clubId, 'recommendations', idea.id))
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t remove that idea. Please try again.'))
    } finally {
      setBusyId('')
    }
  }

  const filtering = search.trim().length > 0 || statusFilter !== 'all'
  const suggestLink = <Link className="button button-primary" to="/recommendations/new"><Icon name="plus" size={18} /> Suggest a book</Link>

  return (
    <div className="page-stack bk">
      <div className="page-header">
        <div>
          <p className="eyebrow">IDEAS FOR THE NEXT CHAPTER</p>
          <h1>Book ideas</h1>
          <p className="page-intro">Books members of {club.clubName} would love to read together. Suggest one, then vote on what comes next.</p>
        </div>
        {suggestLink}
      </div>

      {books !== null && recommendations !== null && (
        <PollSection
          services={services}
          clubId={club.clubId}
          currentUid={currentUid}
          canManage={canManage}
          books={books}
          recommendations={recommendations}
          currentBookId={clubDoc?.currentBookId}
        />
      )}

      <section className="list-card bk-section" aria-labelledby="ai-next-heading">
        <h2 id="ai-next-heading">Stuck for ideas?</h2>
        <p className="bk-quiet">The AI helper can suggest a few books based on what your club has read and enjoyed.</p>
        <AiAssist
          services={services}
          clubId={club.clubId}
          label="Suggest what to read next"
          againLabel="Suggest different books"
          request={{ kind: 'nextBooks' }}
          render={(result) => result.picks.length === 0 ? <p>No suggestions came back this time. Please try again.</p> : (
            <ul className="bk-ai-picks">
              {result.picks.map((pick) => (
                <li key={`${pick.title}-${pick.author}`}>
                  <div>
                    <strong>{pick.title}</strong>{pick.author && <span> by {pick.author}</span>}
                    {pick.why && <p>{pick.why}</p>}
                  </div>
                  <Link className="button button-outline" to={`/recommendations/new?q=${encodeURIComponent(`${pick.title} ${pick.author}`.trim())}`} aria-label={`Add ${pick.title} to ideas`}>
                    <Icon name="plus" size={16} /> Add to ideas
                  </Link>
                </li>
              ))}
            </ul>
          )}
        />
      </section>

      <section className="bk-ideas" aria-labelledby="ideas-heading">
        <div className="bk-section-heading">
          <h2 id="ideas-heading"><Icon name="lightbulb" size={22} /> Ideas from members</h2>
        </div>
        <div className="bk-toolbar">
          <div className="bk-search-box bk-toolbar-search">
            <Icon name="search" size={20} />
            <input type="search" aria-label="Search book ideas" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by title, author, or note" />
          </div>
          <label className="bk-filter">
            <span>Show</span>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | RecommendationStatus)}>
              <option value="all">All ideas</option>
              {recommendationStatuses.map((status) => <option key={status} value={status}>{recommendationLabels[status]}</option>)}
            </select>
          </label>
        </div>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {loadError && <p className="auth-error" role="alert">{loadError}</p>}
        {booksError && <p className="auth-error" role="alert">{booksError}</p>}

        {recommendations === null || books === null ? <p role="status" className="bk-loading">Loading book ideas…</p> : visible.length === 0 ? (
          <div className="list-card bk-empty bk-empty-large">
            <div className="bk-hero-icon" aria-hidden="true"><Icon name="lightbulb" size={28} /></div>
            <h3>{filtering ? 'No book ideas match that.' : 'Every great read starts somewhere.'}</h3>
            <p>{filtering ? 'Try a different search, or show all ideas.' : 'Suggest a book and it will gather here for the club to consider.'}</p>
            {!filtering && suggestLink}
          </div>
        ) : (
          <ul className="bk-idea-list">
            {visible.map((idea) => {
              const book = bookMap.get(idea.bookId)
              const isAuthor = idea.recommendedBy === currentUid
              const busy = busyId === idea.id
              return (
                <li key={idea.id}>
                  <article className="bk-idea-card">
                    <BookCover book={book} size="md" />
                    <div className="bk-idea-copy">
                      <div className="bk-idea-head">
                        {book ? <BookSummary book={book} to={`/books/${book.id}`} /> : (
                          <div className="bk-summary"><strong>A book that’s no longer saved</strong><span>Its details were removed from your club’s books.</span></div>
                        )}
                        <span className={`chip bk-status status-${idea.status}`}>{recommendationLabels[idea.status]}</span>
                      </div>
                      <p className="bk-row-meta"><Icon name="user" size={15} /> Suggested by {isAuthor ? 'you' : memberName(members, idea.recommendedBy, 'a former member')}</p>
                      {idea.note && <p className="bk-note">{idea.note}</p>}
                      {(isAuthor || canManage) && (
                        <div className="bk-inline-actions bk-idea-actions">
                          {canManage && (
                            <label className="bk-filter">
                              <span>Status</span>
                              <select value={idea.status} disabled={busy} aria-label={`Status of ${book?.title ?? 'this idea'}`} onChange={(event) => void updateStatus(idea, event.target.value as RecommendationStatus)}>
                                {recommendationStatuses.map((status) => <option key={status} value={status}>{recommendationLabels[status]}</option>)}
                              </select>
                            </label>
                          )}
                          <Link className="bk-link-button" to={`/recommendations/${idea.id}/edit`} aria-label={`Edit the note for ${book?.title ?? 'this idea'}`}><Icon name="edit" size={16} /> Edit note</Link>
                          <button className="bk-link-button bk-link-danger" type="button" disabled={busy} aria-label={`Remove ${book?.title ?? 'this idea'} from book ideas`} onClick={() => void removeIdea(idea)}><Icon name="trash" size={16} /> Remove</button>
                        </div>
                      )}
                    </div>
                  </article>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
