import { useId, useState, type FormEvent } from 'react'
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { Icon } from '../ui/Icon'
import { useConfirm } from '../ui/confirm'
import { friendlyError, memberName, type ClubMember } from '../lib/club'
import type { FirebaseServices } from '../lib/firebase/client'
import { REVIEW_TEXT_LIMIT, describeSummary, normalizeReviewDraft, reviewDocId, sortReviews, summarizeReviews, type BookReview } from '../lib/reviews'
import { RatingSummary, StarInput, Stars } from './StarRating'
import { useClubReviews } from './data'

/** Member ratings and one-line thoughts for one book. */
export function ReviewSection({
  services,
  clubId,
  bookId,
  bookTitle,
  currentUid,
  members,
}: {
  services: FirebaseServices
  clubId: string
  bookId: string
  bookTitle: string
  currentUid: string
  members: ClubMember[] | null
}) {
  const { items: reviews, error: loadError } = useClubReviews(services, clubId, bookId)
  const sorted = sortReviews(reviews ?? [], currentUid)
  const mine = sorted.find((review) => review.uid === currentUid)
  const others = sorted.filter((review) => review.uid !== currentUid)
  const summary = summarizeReviews(sorted)
  const [editing, setEditing] = useState(false)

  return (
    <section className="list-card bk-section" aria-labelledby="reviews-heading">
      <div className="bk-section-heading">
        <h2 id="reviews-heading">What members thought</h2>
        {summary && <span title={describeSummary(summary)}><RatingSummary summary={summary} size={18} /></span>}
      </div>
      {loadError && <p className="auth-error" role="alert">{loadError}</p>}
      {reviews === null ? <p className="bk-loading" role="status">Loading ratings…</p> : (
        <>
          {mine && !editing ? (
            <MyReview review={mine} services={services} clubId={clubId} bookTitle={bookTitle} onEdit={() => setEditing(true)} />
          ) : (
            <ReviewForm
              key={mine ? 'edit' : 'new'}
              services={services}
              clubId={clubId}
              bookId={bookId}
              currentUid={currentUid}
              existing={mine}
              onDone={() => setEditing(false)}
            />
          )}
          {others.length > 0 ? (
            <ul className="bk-review-list">
              {others.map((review) => (
                <li key={review.uid} className="bk-review">
                  <div className="bk-review-head"><strong>{memberName(members, review.uid)}</strong><Stars value={review.rating} /></div>
                  {review.text && <p>{review.text}</p>}
                </li>
              ))}
            </ul>
          ) : !mine && <p className="bk-quiet">No one has rated this book yet — yours can be the first.</p>}
        </>
      )}
    </section>
  )
}

function MyReview({ review, services, clubId, bookTitle, onEdit }: { review: BookReview; services: FirebaseServices; clubId: string; bookTitle: string; onEdit: () => void }) {
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function remove() {
    if (!(await confirm({ title: 'Remove your rating?', message: `Your stars and thought for “${bookTitle}” will be deleted.`, confirmLabel: 'Remove', danger: true }))) return
    setBusy(true)
    setError(null)
    try {
      await deleteDoc(doc(services.firestore, 'clubs', clubId, 'reviews', reviewDocId(review.bookId, review.uid)))
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t remove your rating. Please try again.'))
      setBusy(false)
    }
  }

  return (
    <div className="bk-my-review">
      <div className="bk-review-head"><strong>Your rating</strong><Stars value={review.rating} size={20} /></div>
      {review.text && <p>{review.text}</p>}
      <div className="bk-inline-actions">
        <button className="bk-link-button" type="button" disabled={busy} onClick={onEdit}><Icon name="edit" size={16} /> Change</button>
        <button className="bk-link-button bk-link-danger" type="button" disabled={busy} onClick={() => void remove()}><Icon name="trash" size={16} /> Remove</button>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
    </div>
  )
}

function ReviewForm({
  services,
  clubId,
  bookId,
  currentUid,
  existing,
  onDone,
}: {
  services: FirebaseServices
  clubId: string
  bookId: string
  currentUid: string
  existing: BookReview | undefined
  onDone: () => void
}) {
  const textId = useId()
  const [rating, setRating] = useState(existing?.rating ?? 0)
  const [text, setText] = useState(existing?.text ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const remaining = REVIEW_TEXT_LIMIT - text.length

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const clean = normalizeReviewDraft(rating, text)
      // The whole document is replaced, so clearing the thought removes it.
      await setDoc(doc(services.firestore, 'clubs', clubId, 'reviews', reviewDocId(bookId, currentUid)), {
        bookId,
        uid: currentUid,
        rating: clean.rating,
        ...(clean.text ? { text: clean.text } : {}),
        updatedAt: serverTimestamp(),
      })
      onDone()
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t save your rating. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="bk-review-form" onSubmit={(event) => void save(event)}>
      <StarInput value={rating} onChange={setRating} label={existing ? 'Your rating' : 'Read it? Give it some stars'} disabled={saving} />
      <div>
        <label className="bk-field-label" htmlFor={textId}>Your thought in a sentence <span className="optional-label">Optional</span></label>
        <input id={textId} type="text" maxLength={REVIEW_TEXT_LIMIT} value={text} onChange={(event) => setText(event.target.value)} placeholder="e.g. Slow start, but the ending stayed with me" aria-describedby={`${textId}-count`} autoComplete="off" />
        <p className="field-help" id={`${textId}-count`}>{remaining} characters left</p>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="bk-form-actions">
        <button className="button button-primary" type="submit" disabled={saving || rating === 0}>{saving ? 'Saving…' : existing ? 'Save changes' : 'Save my rating'}</button>
        {existing && <button className="button button-outline" type="button" disabled={saving} onClick={onDone}>Cancel</button>}
      </div>
    </form>
  )
}
