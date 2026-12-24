import { useEffect, useId, useState, type FormEvent } from 'react'
import { addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore'
import { Link } from 'react-router-dom'
import { friendlyError, memberName, type ClubContext, type ClubMember } from '../lib/club'
import { DATE_POLL_LIMITS, dateAnswerFromData, datePollFromData, normalizeDatePoll, tallyDates, type DateAnswer, type DatePoll } from '../lib/datePolls'
import { describeTimeZone, formatEventDatePart, parseZonedDateTimeInput, toLocalDateTimeInput } from '../lib/events'
import type { FirebaseServices } from '../lib/firebase/client'
import { notifyClub, useEmailEnabled } from '../lib/notify'
import { useConfirm } from '../ui/confirm'
import { Icon } from '../ui/Icon'

type Shared = { services: FirebaseServices; club: ClubContext; currentUid: string }

function deviceTimeZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' }
}

/** Date polls that are still open, newest first. `null` while loading. */
export function useOpenDatePolls(services: FirebaseServices, clubId: string): DatePoll[] | null {
  const [state, setState] = useState<{ clubId: string; polls: DatePoll[] } | null>(null)
  useEffect(() => onSnapshot(collection(services.firestore, 'clubs', clubId, 'datePolls'), (snapshot) => {
    setState({ clubId, polls: snapshot.docs.flatMap((entry) => datePollFromData(entry.id, entry.data()) ?? []).filter((poll) => poll.status === 'open').sort((left, right) => right.createdAt - left.createdAt) })
  }, () => setState({ clubId, polls: [] })), [clubId, services.firestore])
  return state?.clubId === clubId ? state.polls : null
}

function dateLabel(date: Date, timezone: string): string {
  return `${formatEventDatePart(date, timezone, 'date')}, ${formatEventDatePart(date, timezone, 'time')}`
}

/** Home page nudge, shown until the member has answered. */
export function DatePollNudge({ services, club, currentUid }: Shared) {
  const poll = useOpenDatePolls(services, club.clubId)?.[0]
  const pollId = poll?.id
  const [answered, setAnswered] = useState<{ pollId: string; value: boolean } | null>(null)
  useEffect(() => {
    if (!pollId) return
    return onSnapshot(doc(services.firestore, 'clubs', club.clubId, 'datePolls', pollId, 'answers', currentUid), (snapshot) => setAnswered({ pollId, value: snapshot.exists() }), () => setAnswered(null))
  }, [club.clubId, currentUid, pollId, services.firestore])
  if (!poll || answered?.pollId !== poll.id || answered.value) return null
  return (
    <Link className="nudge-card nudge-vote" to="/events">
      <Icon name="calendar" size={22} />
      <span><strong>When can you make it?</strong><small>Pick the dates that suit you for “{poll.title}”.</small></span>
      <Icon name="chevronRight" size={18} />
    </Link>
  )
}

export function StartDatePollForm({ services, club, currentUid, onDone }: Shared & { onDone: (message: string) => void }) {
  const id = useId()
  const [timezone] = useState(deviceTimeZone)
  const [title, setTitle] = useState('Our next gathering')
  const [starts, setStarts] = useState(['', '', ''])
  const emailEnabled = useEmailEnabled(services, club.clubId)
  const [email, setEmail] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const draft = normalizeDatePoll(title, starts, (value) => parseZonedDateTimeInput(value, timezone))
      const created = await addDoc(collection(services.firestore, 'clubs', club.clubId, 'datePolls'), {
        title: draft.title,
        options: draft.options.map((option) => Timestamp.fromDate(option)),
        timezone,
        status: 'open',
        createdBy: currentUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      onDone(emailEnabled && email ? await notifyClub(services, club.clubId, 'dateVote', created.id) : '')
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t start this. Please check the dates and try again.'))
      setSaving(false)
    }
  }

  return (
    <form className="ev-card form-card ev-form ev-date-form" onSubmit={(event) => void submit(event)} noValidate>
      <h2>Find a date that works</h2>
      <p className="ev-muted">Offer a few dates and let everyone tick the ones they can make.</p>
      <label htmlFor={`${id}-title`}>What’s it for?</label>
      <input id={`${id}-title`} maxLength={DATE_POLL_LIMITS.title} value={title} onChange={(event) => setTitle(event.target.value)} />
      <fieldset>
        <legend>Dates to choose from</legend>
        {starts.map((value, index) => (
          <div className="ev-date-row" key={index}>
            <label className="visually-hidden" htmlFor={`${id}-date-${index}`}>Date {index + 1}</label>
            <input id={`${id}-date-${index}`} type="datetime-local" value={value} onChange={(event) => setStarts((current) => current.map((entry, at) => (at === index ? event.target.value : entry)))} />
          </div>
        ))}
        {starts.length < DATE_POLL_LIMITS.maxOptions && <button className="button button-outline" type="button" onClick={() => setStarts((current) => [...current, ''])}><Icon name="plus" size={16} /> Add another date</button>}
        <p className="field-help">Time zone: {describeTimeZone(timezone)}.</p>
      </fieldset>
      {emailEnabled && <label className="ev-check"><input type="checkbox" checked={email} onChange={(event) => setEmail(event.target.checked)} /> <span>Email the club about this</span></label>}
      {error && <p className="ev-error" role="alert">{error}</p>}
      <div className="ev-actions">
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Starting…' : 'Ask the club'}</button>
        <button className="button button-outline" type="button" disabled={saving} onClick={() => onDone('')}>Cancel</button>
      </div>
    </form>
  )
}

/** One open question: members tick the dates they can make; organizers pick one. */
export function DatePollCard({ services, club, currentUid, members, canManage, poll }: Shared & { members: ClubMember[] | null; canManage: boolean; poll: DatePoll }) {
  const headingId = useId()
  const confirm = useConfirm()
  const [answers, setAnswers] = useState<DateAnswer[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [now] = useState(() => Date.now())
  const pollRef = doc(services.firestore, 'clubs', club.clubId, 'datePolls', poll.id)

  useEffect(() => onSnapshot(collection(services.firestore, 'clubs', club.clubId, 'datePolls', poll.id, 'answers'), (snapshot) => {
    setAnswers(snapshot.docs.map((entry) => dateAnswerFromData(entry.id, entry.data())))
  }, () => { setAnswers([]); setError('We couldn’t load everyone’s answers.') }), [club.clubId, poll.id, services.firestore])

  const mine = answers?.find((answer) => answer.uid === currentUid)
  const { people, best } = tallyDates(poll.options.length, answers ?? [])
  const waiting = members && answers ? members.filter((member) => !answers.some((answer) => answer.uid === member.uid)) : []

  async function run(action: () => Promise<unknown>, fallback: string) {
    setBusy(true)
    setError(null)
    try { await action() } catch (cause) { setError(friendlyError(cause, fallback)) } finally { setBusy(false) }
  }
  const save = (picks: number[]) => run(() => setDoc(doc(pollRef, 'answers', currentUid), { picks: [...picks].sort((a, b) => a - b), updatedAt: serverTimestamp() }), 'We couldn’t save your answer. Please try again.')
  const toggle = (index: number) => save(mine?.picks.includes(index) ? mine.picks.filter((pick) => pick !== index) : [...(mine?.picks ?? []), index])

  async function close() {
    if (!(await confirm({ title: 'Close this without choosing a date?', message: 'It will disappear from this page for everyone.', confirmLabel: 'Close it' }))) return
    await run(() => updateDoc(pollRef, { status: 'closed', updatedAt: serverTimestamp() }), 'We couldn’t close this. Please try again.')
  }
  async function remove() {
    if (!(await confirm({ title: `Delete “${poll.title}”?`, message: 'The dates and everyone’s answers will be removed.', confirmLabel: 'Delete', danger: true }))) return
    await run(() => deleteDoc(pollRef), 'We couldn’t delete this. Please try again.')
  }

  return (
    <section className="ev-card ev-date-poll" aria-labelledby={headingId}>
      <div className="ev-card-heading">
        <h2 id={headingId}><Icon name="calendar" size={20} /> When can you make it?</h2>
        <p className="ev-summary">{poll.title}</p>
      </div>
      <p className="ev-muted">Tick every date that works for you. You can change your answer until a date is picked.</p>
      {answers === null ? <p className="ev-muted" role="status">Loading answers…</p> : (
        <ul className="ev-date-options">
          {poll.options.map((option, index) => {
            const names = people[index].map((uid) => (uid === currentUid ? 'You' : memberName(members, uid, 'A former member')))
            const leading = best.includes(index)
            const past = option.getTime() <= now
            const params = new URLSearchParams({ start: toLocalDateTimeInput(option, poll.timezone), tz: poll.timezone, title: poll.title, datePoll: poll.id, pick: String(index) })
            return (
              <li key={option.getTime()} className={leading ? 'is-leading' : ''}>
                <label className="ev-date-option">
                  <input type="checkbox" checked={mine?.picks.includes(index) ?? false} disabled={busy} onChange={() => void toggle(index)} />
                  <span>
                    <strong>{dateLabel(option, poll.timezone)}</strong>
                    <small>{names.length === 0 ? 'Nobody yet' : `${names.length} can make it: ${names.join(', ')}`}</small>
                  </span>
                  {leading && <span className="chip ev-chip-going">Best so far</span>}
                </label>
                {canManage && !past && <Link className="button button-soft" to={`/events/new?${params}`}>Use this date<span className="visually-hidden">: {dateLabel(option, poll.timezone)}</span></Link>}
              </li>
            )
          })}
        </ul>
      )}
      {answers !== null && !mine && <button className="button button-outline" type="button" disabled={busy} onClick={() => void save([])}>None of these work for me</button>}
      {mine && <p className="ev-success" role="status"><Icon name="check" size={16} /> {mine.picks.length === 0 ? 'Saved: none of these work for you.' : 'Your answer is saved.'}</p>}
      {waiting.length > 0 && <p className="ev-waiting"><span className="ev-waiting-label">Haven’t answered yet:</span> {waiting.map((member) => member.displayName).join(', ')}</p>}
      {error && <p className="ev-error" role="alert">{error}</p>}
      {canManage && (
        <div className="ev-actions ev-date-admin">
          <button className="button button-outline" type="button" disabled={busy} onClick={() => void close()}>Close without choosing</button>
          <button className="button ev-delete" type="button" disabled={busy} onClick={() => void remove()}><Icon name="trash" size={17} /> Delete</button>
        </div>
      )}
    </section>
  )
}
