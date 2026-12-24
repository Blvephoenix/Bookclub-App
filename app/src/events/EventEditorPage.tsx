import { useState, type FormEvent } from 'react'
import { addDoc, collection, doc, updateDoc } from 'firebase/firestore'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { canManageClub, friendlyError, useClubDoc, useClubMembers, type ClubContext } from '../lib/club'
import { describeTimeZone, emptyEventForm, eventFormFromEvent, EVENT_LIMITS, normalizeEventForm, type ClubEvent, type EventFormValues } from '../lib/events'
import type { FirebaseServices } from '../lib/firebase/client'
import { hostSuggestionHint, suggestNextHost } from '../lib/hosts'
import { Icon } from '../ui/Icon'
import { useClubBookOptions, useClubEvents } from './data'
import { eventCreatePayload, eventUpdatePayload } from './payloads'

type PageProps = { services: FirebaseServices; club: ClubContext; currentUid: string }

function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

function Optional() {
  return <span className="ev-optional">(optional)</span>
}

/**
 * The form itself. `existing` is the gathering being edited, or null for a new
 * one. The book starts as "not chosen yet" (null) on a new gathering so the
 * club's current read can be filled in once loaded, without overwriting
 * anything the organizer has already picked. The host is never filled in on
 * the organizer's behalf: whose turn it is is only offered as a suggestion,
 * because saving a name tells the whole club that person is hosting.
 */
function EventForm({ services, club, currentUid, existing, events }: PageProps & { existing: ClubEvent | null; events: ClubEvent[] | null }) {
  const navigate = useNavigate()
  const members = useClubMembers(services, club.clubId)
  const clubDoc = useClubDoc(services, club.clubId)
  const { books, error: booksError } = useClubBookOptions(services, club.clubId)
  const [values, setValues] = useState<EventFormValues>(() => (existing ? eventFormFromEvent(existing) : emptyEventForm(deviceTimeZone())))
  const [hostChoice, setHostChoice] = useState(existing?.hostUid ?? '')
  const [bookChoice, setBookChoice] = useState<string | null>(existing ? existing.bookId ?? '' : null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const suggestion = members && events ? suggestNextHost(events, members, { excludeEventId: existing?.id }) : null
  const hostUid = hostChoice
  const currentBookId = clubDoc?.currentBookId && books?.some((book) => book.id === clubDoc.currentBookId) ? clubDoc.currentBookId : ''
  const bookId = bookChoice ?? currentBookId
  const hostMissing = Boolean(hostUid) && members !== null && !members.some((member) => member.uid === hostUid)
  const bookMissing = Boolean(bookId) && books !== null && !books.some((book) => book.id === bookId)
  const cancelTo = existing ? `/events/${existing.id}` : '/events'

  function update(field: keyof EventFormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    let fields
    try {
      fields = normalizeEventForm({ ...values, hostUid, bookId })
    } catch (cause) {
      setError(friendlyError(cause, 'Please check the details and try again.'))
      return
    }
    setSaving(true)
    try {
      if (existing) {
        await updateDoc(doc(services.firestore, 'clubs', club.clubId, 'events', existing.id), eventUpdatePayload(fields))
        navigate(`/events/${existing.id}`)
      } else {
        const created = await addDoc(collection(services.firestore, 'clubs', club.clubId, 'events'), eventCreatePayload(fields, currentUid))
        navigate(`/events/${created.id}`)
      }
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t save this gathering. Please check the details and try again.'))
      setSaving(false)
    }
  }

  return (
    <form className="form-card ev-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <fieldset>
        <legend>The basics</legend>
        <label htmlFor="event-title">Name of the gathering</label>
        <input id="event-title" required maxLength={EVENT_LIMITS.title} value={values.title} onChange={(event) => update('title', event.target.value)} placeholder="e.g. March book chat" />

        <div className="ev-form-pair">
          <div>
            <label htmlFor="event-start">Starts</label>
            <input id="event-start" type="datetime-local" required value={values.startsAt} onChange={(event) => update('startsAt', event.target.value)} />
          </div>
          <div>
            <label htmlFor="event-end">Ends <Optional /></label>
            <input id="event-end" type="datetime-local" min={values.startsAt || undefined} value={values.endsAt} onChange={(event) => update('endsAt', event.target.value)} />
          </div>
        </div>
        <p className="field-help ev-timezone"><Icon name="clock" size={16} /> <span>Time zone: <strong>{describeTimeZone(values.timezone)}</strong>. {existing ? 'Times are shown in the time zone this gathering was planned in.' : 'These are the times on your own clock.'}</span></p>
      </fieldset>

      <fieldset>
        <legend>Where</legend>
        <label htmlFor="event-venue">Venue <Optional /></label>
        <input id="event-venue" maxLength={EVENT_LIMITS.venueName} value={values.venueName} onChange={(event) => update('venueName', event.target.value)} placeholder="e.g. Fellowship Hall" />
        <label htmlFor="event-address">Address or directions <Optional /></label>
        <textarea id="event-address" rows={2} maxLength={EVENT_LIMITS.venueAddress} value={values.venueAddress} onChange={(event) => update('venueAddress', event.target.value)} placeholder="Street address, where to park, which door to use…" />
        <label htmlFor="event-online">Online meeting link <Optional /></label>
        <textarea id="event-online" rows={2} maxLength={EVENT_LIMITS.onlineDetails} value={values.onlineDetails} onChange={(event) => update('onlineDetails', event.target.value)} placeholder="Paste a Zoom or Meet link if people can join from home" />
        <p className="field-help">Only members of {club.clubName} can see where you’re meeting.</p>
      </fieldset>

      <fieldset>
        <legend>Who and what</legend>
        <label htmlFor="event-host">Host</label>
        <select id="event-host" value={hostUid} disabled={members === null} aria-describedby="event-host-help" onChange={(event) => setHostChoice(event.target.value)}>
          <option value="">No host yet</option>
          {hostMissing && <option value={hostUid}>A former member</option>}
          {(members ?? []).map((member) => <option key={member.uid} value={member.uid}>{member.displayName}{member.uid === currentUid ? ' (you)' : ''}</option>)}
        </select>
        <p className="field-help" id="event-host-help">
          {members === null ? 'Loading members…' : suggestion && members.length > 1 ? `${hostSuggestionHint(suggestion)}.` : 'Choose who is hosting, or leave it for later.'}
          {suggestion && members && members.length > 1 && hostUid !== suggestion.uid && (
            <> <button className="ev-use-suggestion" type="button" onClick={() => setHostChoice(suggestion.uid)}>Choose {suggestion.uid === currentUid ? 'me' : suggestion.displayName}</button></>
          )}
        </p>

        <label htmlFor="event-book">Book we’re discussing <Optional /></label>
        <select id="event-book" value={bookId} disabled={books === null} aria-describedby="event-book-help" onChange={(event) => setBookChoice(event.target.value)}>
          <option value="">Not decided yet</option>
          {bookMissing && <option value={bookId}>A book that is no longer on the list</option>}
          {(books ?? []).map((book) => <option key={book.id} value={book.id}>{book.title}{book.authors.length ? ` — ${book.authors.join(', ')}` : ''}</option>)}
        </select>
        <p className="field-help" id="event-book-help">
          {booksError ?? (books === null
            ? 'Loading the club’s books…'
            : books.length === 0
              ? 'Your club hasn’t saved any books yet. You can add one on the Books page and come back.'
              : !existing && bookChoice === null && currentBookId ? 'We’ve picked the book your club is reading now. Change it if you like.' : 'Pick from the books your club has saved.')}
        </p>

        <label htmlFor="event-bring">What to bring <Optional /></label>
        <textarea id="event-bring" rows={2} maxLength={EVENT_LIMITS.bringNote} value={values.bringNote} onChange={(event) => update('bringNote', event.target.value)} placeholder="e.g. A snack to share. Coffee and tea provided." />
        <p className="field-help">Members can also sign up to bring something when they reply.</p>

        <label htmlFor="event-notes">Anything else to know <Optional /></label>
        <textarea id="event-notes" rows={3} maxLength={EVENT_LIMITS.notes} value={values.notes} onChange={(event) => update('notes', event.target.value)} placeholder="e.g. We’ll cover chapters 1–10. Guests welcome!" />
      </fieldset>

      {error && <p role="alert" className="ev-error">{error}</p>}
      <div className="ev-actions">
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : existing ? 'Save changes' : 'Save gathering'}</button>
        <Link className="button button-outline" to={cancelTo}>Cancel</Link>
      </div>
    </form>
  )
}

/** Plan a new gathering, or edit an existing one (organizers only). */
export function EventEditorPage({ services, club, currentUid }: PageProps) {
  const { eventId } = useParams()
  const { events, error } = useClubEvents(services, club.clubId)
  const existing = eventId ? events?.find((event) => event.id === eventId) ?? null : null

  if (!canManageClub(club)) {
    return (
      <div className="page-stack narrow-page gatherings">
        <Link className="ev-back" to="/events"><Icon name="arrowLeft" size={18} /> All gatherings</Link>
        <p className="ev-error" role="alert">Only the club’s organizers can plan or change gatherings.</p>
      </div>
    )
  }

  return (
    <div className="page-stack narrow-page gatherings">
      <Link className="ev-back" to={eventId ? `/events/${eventId}` : '/events'}><Icon name="arrowLeft" size={18} /> {eventId ? 'Back to the gathering' : 'All gatherings'}</Link>
      <div className="page-header">
        <div>
          <p className="eyebrow">{eventId ? 'UPDATE THE PLAN' : 'MAKE A DATE'}</p>
          <h1>{eventId ? 'Edit gathering' : 'Plan a gathering'}</h1>
          <p className="page-intro">{eventId ? 'Change anything you need. Members see the update straight away.' : 'Only the name and start time are needed. You can fill in the rest later.'}</p>
        </div>
      </div>
      {eventId && events === null ? (
        <p role="status" className="ev-muted">Loading gathering…</p>
      ) : eventId && !existing ? (
        <p className="ev-error" role="alert">{error ?? 'We couldn’t find this gathering. It may have been removed.'}</p>
      ) : (
        <EventForm key={eventId ?? 'new'} services={services} club={club} currentUid={currentUid} existing={existing} events={events} />
      )}
    </div>
  )
}
