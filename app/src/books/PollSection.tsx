import { useMemo, useState, type FormEvent } from 'react'
import { addDoc, collection, deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { Link } from 'react-router-dom'
import { Icon } from '../ui/Icon'
import { useConfirm } from '../ui/confirm'
import { callFunction, friendlyError } from '../lib/club'
import type { FirebaseServices } from '../lib/firebase/client'
import { notifyClub, useEmailEnabled } from '../lib/notify'
import { describeBookBrief, sortBooksByTitle, type ClubBook } from '../lib/books'
import { DEFAULT_POLL_TITLE, POLL_LIMITS, describeLeader, normalizePollDraft, pickWinner, sortPolls, tallyPoll, totalVotes, type Poll } from '../lib/polls'
import { BookCover } from './BookCover'
import { usePollVotes, usePolls, type Recommendation } from './data'

type SharedProps = {
  services: FirebaseServices
  clubId: string
  currentUid: string
  canManage: boolean
  books: ClubBook[]
  recommendations: Recommendation[]
  currentBookId: string | undefined
}

const CLOSED_PREVIEW = 2

/** "Vote on our next read": admins start and close votes; every member gets one vote per poll. */
export function PollSection(props: SharedProps) {
  const { services, clubId, canManage, books } = props
  const { items: polls, error } = usePolls(services, clubId)
  const [starting, setStarting] = useState(false)
  const [showAllClosed, setShowAllClosed] = useState(false)
  const sorted = sortPolls(polls ?? [])
  const open = sorted.filter((poll) => poll.status === 'open')
  const closed = sorted.filter((poll) => poll.status === 'closed')
  const shownClosed = showAllClosed ? closed : closed.slice(0, CLOSED_PREVIEW)

  return (
    <section className="list-card bk-section" aria-labelledby="polls-heading">
      <div className="bk-section-heading">
        <h2 id="polls-heading"><Icon name="vote" size={22} /> Vote on our next read</h2>
        {canManage && !starting && (
          <button className="button button-soft" type="button" onClick={() => setStarting(true)}><Icon name="plus" size={18} /> Start a vote</button>
        )}
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {starting && <StartPollForm {...props} onDone={() => setStarting(false)} />}
      {polls === null ? <p className="bk-loading" role="status">Loading votes…</p> : sorted.length === 0 && !starting ? (
        <p className="bk-quiet">
          {canManage
            ? 'No vote is running. When you have a few ideas, start a vote and let everyone choose.'
            : 'No vote is running right now. When a club admin starts one, you can cast your vote here.'}
        </p>
      ) : (
        <ul className="bk-poll-list">
          {[...open, ...shownClosed].map((poll) => <li key={poll.id}><PollCard {...props} poll={poll} books={books} /></li>)}
        </ul>
      )}
      {closed.length > CLOSED_PREVIEW && (
        <button className="bk-link-button" type="button" aria-expanded={showAllClosed} onClick={() => setShowAllClosed(!showAllClosed)}>
          {showAllClosed ? 'Hide older votes' : `Show ${closed.length - CLOSED_PREVIEW} older ${closed.length - CLOSED_PREVIEW === 1 ? 'vote' : 'votes'}`}
        </button>
      )}
    </section>
  )
}

function StartPollForm({ services, clubId, currentUid, books, recommendations, onDone }: SharedProps & { onDone: () => void }) {
  const ideaBookIds = useMemo(() => {
    const ids = recommendations.filter((idea) => idea.status === 'suggested' || idea.status === 'shortlisted').map((idea) => idea.bookId)
    return [...new Set(ids)]
  }, [recommendations])
  const shortlisted = useMemo(() => [...new Set(recommendations.filter((idea) => idea.status === 'shortlisted').map((idea) => idea.bookId))], [recommendations])
  const [title, setTitle] = useState(DEFAULT_POLL_TITLE)
  const emailEnabled = useEmailEnabled(services, clubId)
  const [email, setEmail] = useState(true)
  const [selected, setSelected] = useState<string[]>(() => shortlisted.slice(0, POLL_LIMITS.maxBooks))
  const [showAll, setShowAll] = useState(ideaBookIds.length < POLL_LIMITS.minBooks)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const sortedBooks = useMemo(() => sortBooksByTitle(books), [books])
  const ideaBooks = sortedBooks.filter((book) => ideaBookIds.includes(book.id))
  const otherBooks = sortedBooks.filter((book) => !ideaBookIds.includes(book.id))
  const atLimit = selected.length >= POLL_LIMITS.maxBooks

  function toggle(bookId: string, checked: boolean) {
    setSelected((current) => checked ? [...new Set([...current, bookId])] : current.filter((id) => id !== bookId))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      // Keep the choices in a steady A–Z order no matter the order they were ticked.
      const ordered = sortedBooks.filter((book) => selected.includes(book.id)).map((book) => book.id)
      const draft = normalizePollDraft(title, ordered)
      const created = await addDoc(collection(services.firestore, 'clubs', clubId, 'polls'), {
        title: draft.title,
        bookIds: draft.bookIds,
        status: 'open',
        createdBy: currentUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      if (emailEnabled && email) await notifyClub(services, clubId, 'bookVote', created.id)
      onDone()
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t start the vote. Please try again.'))
      setSaving(false)
    }
  }

  const option = (book: ClubBook, tag?: string) => {
    const checked = selected.includes(book.id)
    return (
      <li key={book.id}>
        <label className={`bk-pick${checked ? ' is-checked' : ''}`}>
          <input type="checkbox" checked={checked} disabled={!checked && atLimit} onChange={(event) => toggle(book.id, event.target.checked)} />
          <BookCover book={book} />
          <span className="bk-summary"><strong>{book.title}</strong><span>{describeBookBrief(book)}</span></span>
          {tag && <span className="chip chip-lilac">{tag}</span>}
        </label>
      </li>
    )
  }

  return (
    <form className="bk-poll-form" onSubmit={(event) => void submit(event)} aria-label="Start a vote">
      <div>
        <label className="bk-field-label" htmlFor="poll-title">What are you asking?</label>
        <input id="poll-title" type="text" required maxLength={POLL_LIMITS.title} value={title} onChange={(event) => setTitle(event.target.value)} autoComplete="off" />
      </div>
      <fieldset className="bk-plain-fieldset">
        <legend className="bk-field-label">Books to choose between <span className="bk-quiet">— pick {POLL_LIMITS.minBooks} to {POLL_LIMITS.maxBooks}</span></legend>
        {books.length < POLL_LIMITS.minBooks ? (
          <p className="bk-quiet">You need at least two saved books before you can start a vote. <Link className="bk-inline-link" to="/recommendations/new">Suggest a book</Link> first.</p>
        ) : (
          <>
            {ideaBooks.length > 0 && <ul className="bk-pick-list">{ideaBooks.map((book) => option(book, shortlisted.includes(book.id) ? 'Shortlisted' : undefined))}</ul>}
            {ideaBooks.length === 0 && <p className="bk-quiet">There are no open book ideas yet, so here are all your club’s saved books.</p>}
            {otherBooks.length > 0 && ideaBooks.length > 0 && (
              <button className="bk-link-button" type="button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Hide other saved books' : 'Choose from other saved books too'}
              </button>
            )}
            {(showAll || ideaBooks.length === 0) && otherBooks.length > 0 && <ul className="bk-pick-list">{otherBooks.map((book) => option(book))}</ul>}
          </>
        )}
        <p className="bk-quiet" role="status">{selected.length} chosen{atLimit ? ' — that’s the most a vote can have' : ''}</p>
      </fieldset>
      {emailEnabled && <label className="bk-check"><input type="checkbox" checked={email} onChange={(event) => setEmail(event.target.checked)} /> <span>Email the club about this</span></label>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="bk-form-actions">
        <button className="button button-primary" type="submit" disabled={saving || selected.length < POLL_LIMITS.minBooks}>{saving ? 'Starting…' : 'Start the vote'}</button>
        <button className="button button-outline" type="button" disabled={saving} onClick={onDone}>Cancel</button>
      </div>
    </form>
  )
}

function PollCard({ services, clubId, currentUid, canManage, books, recommendations, currentBookId, poll }: SharedProps & { poll: Poll }) {
  const { items: votes, error: votesError } = usePollVotes(services, clubId, poll.id)
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const bookMap = useMemo(() => new Map(books.map((book) => [book.id, book])), [books])
  const titles = useMemo(() => Object.fromEntries(poll.bookIds.map((bookId) => [bookId, bookMap.get(bookId)?.title ?? 'A book that was removed'])), [bookMap, poll.bookIds])
  const rows = tallyPoll(poll.bookIds, votes ?? [])
  const total = totalVotes(rows)
  const myVote = votes?.find((vote) => vote.uid === currentUid)?.bookId
  const isOpen = poll.status === 'open'
  const winner = poll.winnerBookId ? bookMap.get(poll.winnerBookId) : undefined
  const pollRef = doc(services.firestore, 'clubs', clubId, 'polls', poll.id)
  const voteRef = doc(services.firestore, 'clubs', clubId, 'polls', poll.id, 'votes', currentUid)

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true)
    setError(null)
    setNotice('')
    try {
      await action()
    } catch (cause) {
      setError(friendlyError(cause, fallback))
    } finally {
      setBusy(false)
    }
  }

  const castVote = (bookId: string) => run(async () => {
    await setDoc(voteRef, { bookId, updatedAt: serverTimestamp() })
    setNotice(`Your vote for “${titles[bookId]}” is in. You can change it until the vote closes.`)
  }, 'We couldn’t save your vote. Please try again.')

  const removeVote = () => run(async () => {
    await deleteDoc(voteRef)
    setNotice('Your vote has been removed.')
  }, 'We couldn’t remove your vote. Please try again.')

  async function closePoll() {
    const winnerId = pickWinner(poll.bookIds, votes ?? [], titles)
    const ok = await confirm({
      title: 'Close this vote?',
      message: winnerId ? `“${titles[winnerId]}” will be announced as the winner. Members won’t be able to vote or change their vote afterwards.` : 'Nobody has voted yet, so there won’t be a winner. Members won’t be able to vote afterwards.',
      confirmLabel: 'Close the vote',
    })
    if (!ok) return
    await run(() => updateDoc(pollRef, {
      status: 'closed',
      ...(winnerId ? { winnerBookId: winnerId } : {}),
      updatedAt: serverTimestamp(),
    }), 'We couldn’t close the vote. Please try again.')
  }

  async function deletePoll() {
    if (!(await confirm({ title: 'Delete this vote?', message: `“${poll.title}” and its results will be removed for everyone.`, confirmLabel: 'Delete', danger: true }))) return
    await run(() => deleteDoc(pollRef), 'We couldn’t delete the vote. Please try again.')
  }

  const makeCurrentRead = (book: ClubBook) => run(async () => {
    await callFunction(services, 'updateClub', { clubId, currentBookId: book.id })
    const idea = recommendations.find((entry) => entry.bookId === book.id && entry.status !== 'chosen' && entry.status !== 'read')
    if (idea) {
      await updateDoc(doc(services.firestore, 'clubs', clubId, 'recommendations', idea.id), {
        status: 'chosen',
        statusUpdatedBy: currentUid,
        updatedAt: serverTimestamp(),
      })
    }
    setNotice(`“${book.title}” is now your club’s current read.`)
  }, 'We couldn’t set the current read. Please try again.')

  return (
    <article className={`bk-poll${isOpen ? '' : ' is-closed'}`} aria-labelledby={`poll-${poll.id}-title`}>
      <div className="bk-poll-head">
        <h3 id={`poll-${poll.id}-title`}>{poll.title}</h3>
        <span className={`chip ${isOpen ? 'chip-lilac' : ''}`}>{isOpen ? 'Voting is open' : 'Vote closed'}</span>
      </div>

      {!isOpen && (
        <div className="bk-poll-winner">
          <Icon name="crown" size={22} />
          {poll.winnerBookId ? (
            <p>The club chose <strong>{winner ? <Link className="bk-title-link" to={`/books/${winner.id}`}>{winner.title}</Link> : 'a book that has since been removed'}</strong>.</p>
          ) : <p>This vote closed without a winner.</p>}
          {canManage && winner && winner.id !== currentBookId && (
            <button className="button button-primary" type="button" disabled={busy} onClick={() => void makeCurrentRead(winner)}>Make this our current read</button>
          )}
          {winner && winner.id === currentBookId && <span className="chip chip-peach"><Icon name="bookOpen" size={14} /> Currently reading</span>}
        </div>
      )}

      {votesError && <p className="auth-error" role="alert">{votesError}</p>}
      {votes === null ? <p className="bk-loading" role="status">Loading votes…</p> : (
        <>
          <p className="bk-poll-leader">{isOpen ? describeLeader(rows, titles) : `${total} ${total === 1 ? 'vote' : 'votes'} in total`}</p>
          <fieldset className="bk-plain-fieldset">
            <legend className="visually-hidden">{isOpen ? `Choose one book: ${poll.title}` : `Results: ${poll.title}`}</legend>
          <ul className="bk-poll-options">
            {rows.map((row) => {
              const book = bookMap.get(row.bookId)
              const mine = myVote === row.bookId
              const countText = `${row.votes} ${row.votes === 1 ? 'vote' : 'votes'}${total > 0 ? ` · ${row.percent}%` : ''}`
              const body = (
                <>
                  <BookCover book={book} />
                  <span className="bk-summary">
                    <strong>{titles[row.bookId]}</strong>
                    {book && <span>{describeBookBrief(book)}</span>}
                  </span>
                </>
              )
              return (
                <li key={row.bookId} className={`bk-poll-option${row.leading ? ' is-leading' : ''}${mine ? ' is-mine' : ''}`}>
                  {isOpen ? (
                    <label className="bk-poll-choice">
                      <input type="radio" name={`poll-${poll.id}`} checked={mine} disabled={busy || !book} onChange={() => void castVote(row.bookId)} />
                      {body}
                    </label>
                  ) : <div className="bk-poll-choice">{body}</div>}
                  <div className="bk-poll-result">
                    <div className="bk-poll-bar" aria-hidden="true"><span style={{ width: `${row.percent}%` }} /></div>
                    <span className="bk-poll-count">
                      {countText}
                      {mine && <span className="bk-poll-mine"><Icon name="check" size={14} /> Your vote</span>}
                    </span>
                    {book && <Link className="bk-inline-link" to={`/books/${book.id}`} aria-label={`About ${book.title}`}>About this book</Link>}
                  </div>
                </li>
              )
            })}
          </ul>
          </fieldset>
        </>
      )}

      <p className="success-message bk-live-note" role="status">{notice}</p>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {(canManage || (isOpen && myVote)) && (
        <div className="bk-inline-actions bk-poll-actions">
          {isOpen && myVote && <button className="bk-link-button" type="button" disabled={busy} onClick={() => void removeVote()}>Remove my vote</button>}
          {canManage && isOpen && <button className="button button-outline" type="button" disabled={busy || votes === null} onClick={() => void closePoll()}>Close the vote</button>}
          {canManage && <button className="bk-link-button bk-link-danger" type="button" disabled={busy} onClick={() => void deletePoll()}><Icon name="trash" size={16} /> Delete</button>}
        </div>
      )}
    </article>
  )
}
