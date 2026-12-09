import { useEffect, useState, type FormEvent } from 'react'
import { addDoc, collection, deleteDoc, deleteField, doc, onSnapshot, orderBy, query, serverTimestamp, Timestamp, updateDoc } from 'firebase/firestore'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { FirebaseServices } from './lib/firebase/client'
import { formatEventDatePart, parseZonedDateTimeInput, toLocalDateTimeInput } from './lib/events'

type EventClub = { clubId: string; clubName: string; role: 'owner' | 'admin' | 'member' }
type ClubEvent = {
  id: string
  title: string
  startsAt: Timestamp
  endsAt?: Timestamp
  timezone: string
  venueName: string
  venueAddress?: string
  onlineDetails?: string
  hostUid?: string
  notes: string
  status: 'scheduled' | 'cancelled'
  createdBy: string
  createdAt: Timestamp
  updatedAt: Timestamp
}
type EventFormValues = {
  title: string
  startsAt: string
  endsAt: string
  timezone: string
  venueName: string
  venueAddress: string
  onlineDetails: string
  notes: string
  status: 'scheduled' | 'cancelled'
}

export function EventsPage({ services, club }: { services: FirebaseServices; club: EventClub }) {
  const [events, setEvents] = useState<ClubEvent[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useState<'upcoming' | 'past'>('upcoming')
  const [now] = useState(() => Date.now())
  const canManage = club.role === 'owner' || club.role === 'admin'

  useEffect(() => {
    const eventsQuery = query(collection(services.firestore, 'clubs', club.clubId, 'events'), orderBy('startsAt', 'asc'))
    return onSnapshot(eventsQuery, (snapshot) => {
      setEvents(snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }) as ClubEvent))
      setError(null)
    }, () => setError('Could not load events for this club.'))
  }, [club.clubId, services.firestore])

  const visibleEvents = (events ?? []).filter((event) => view === 'upcoming'
    ? event.startsAt.toMillis() >= now
    : event.startsAt.toMillis() < now)

  return (
    <div className="page-stack">
      <div className="page-header">
        <div><p className="eyebrow">MAKE A DATE</p><h1>Gatherings</h1><p className="page-intro">Events and meeting places for {club.clubName}. Details are visible only to active members of this club.</p></div>
        {canManage && <Link className="button button-primary" to="/events/new">＋ Plan a gathering</Link>}
      </div>
      <div className="event-tabs" role="tablist" aria-label="Event time period">
        <button type="button" role="tab" aria-selected={view === 'upcoming'} className={view === 'upcoming' ? 'is-active' : ''} onClick={() => setView('upcoming')}>Upcoming</button>
        <button type="button" role="tab" aria-selected={view === 'past'} className={view === 'past' ? 'is-active' : ''} onClick={() => setView('past')}>Past gatherings</button>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {events === null ? <p role="status" className="field-help">Loading club events…</p> : visibleEvents.length > 0 ? (
        <section className="event-list" aria-label={view === 'upcoming' ? 'Upcoming club events' : 'Past club events'}>
          {visibleEvents.map((event) => <EventListCard key={event.id} event={event} />)}
        </section>
      ) : (
        <section className="list-card empty-state-card">
          <div className="empty-illustration" aria-hidden="true">◷</div>
          <h2>{view === 'upcoming' ? 'No gatherings planned yet.' : 'No past gatherings yet.'}</h2>
          <p>{view === 'upcoming' && canManage ? 'Choose a date and place for your next club get-together.' : 'Club event history will be kept here.'}</p>
          {view === 'upcoming' && canManage && <Link className="button button-primary" to="/events/new">＋ Plan a gathering</Link>}
        </section>
      )}
      <p className="privacy-note">Meeting locations are private to active members of {club.clubName}.</p>
    </div>
  )
}

function EventListCard({ event }: { event: ClubEvent }) {
  return (
    <article className={`event-list-card${event.status === 'cancelled' ? ' is-cancelled' : ''}`}>
      <div className="event-date event-date-small"><span>{formatEventDatePart(event.startsAt.toDate(), event.timezone, 'month')}</span><strong>{formatEventDatePart(event.startsAt.toDate(), event.timezone, 'day')}</strong><span>{formatEventDatePart(event.startsAt.toDate(), event.timezone, 'weekday')}</span></div>
      <div className="event-list-copy">
        <div className="event-title-row"><h2>{event.title}</h2>{event.status === 'cancelled' && <span className="cancelled-pill">Cancelled</span>}</div>
        <p>{formatEventDatePart(event.startsAt.toDate(), event.timezone, 'date')} · {formatEventDatePart(event.startsAt.toDate(), event.timezone, 'time')}</p>
        <p className="event-private-location"><span aria-hidden="true">⌖</span> {event.venueName || 'Venue to be announced'}{event.venueAddress ? ` · ${event.venueAddress}` : ''}</p>
      </div>
      <Link className="round-link" to={`/events/${event.id}`} aria-label={`View ${event.title}`}>→</Link>
    </article>
  )
}

export function EventDetailPage({ services, club }: { services: FirebaseServices; club: EventClub }) {
  const { eventId } = useParams()
  const navigate = useNavigate()
  const [event, setEvent] = useState<ClubEvent | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const canManage = club.role === 'owner' || club.role === 'admin'

  useEffect(() => {
    if (!eventId) return
    return onSnapshot(doc(services.firestore, 'clubs', club.clubId, 'events', eventId), (snapshot) => {
      setEvent(snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() } as ClubEvent) : null)
      setLoaded(true)
      setError(null)
    }, () => {
      setError('This event is unavailable to your account.')
      setLoaded(true)
    })
  }, [club.clubId, eventId, services.firestore])

  async function updateStatus(status: 'scheduled' | 'cancelled') {
    if (!event || !eventId) return
    if (status === 'cancelled' && !window.confirm(`Cancel “${event.title}”?`)) return
    setBusy(true)
    setError(null)
    try {
      await updateDoc(doc(services.firestore, 'clubs', club.clubId, 'events', eventId), {
        status,
        updatedAt: serverTimestamp(),
      })
    } catch {
      setError('Could not update this event. Only club admins can manage events.')
    } finally {
      setBusy(false)
    }
  }

  async function removeEvent() {
    if (!event || !eventId || !window.confirm(`Delete “${event.title}” permanently?`)) return
    setBusy(true)
    setError(null)
    try {
      await deleteDoc(doc(services.firestore, 'clubs', club.clubId, 'events', eventId))
      navigate('/events')
    } catch {
      setError('Could not delete this event. Only club admins can manage events.')
    } finally {
      setBusy(false)
    }
  }

  if (!loaded) return <p role="status" className="field-help">Loading event…</p>
  if (!event) return <div className="page-stack"><p className="auth-error" role="alert">{error ?? 'This event could not be found.'}</p><Link className="text-link" to="/events">← Back to events</Link></div>

  return (
    <div className="page-stack narrow-page">
      <Link className="text-link back-link" to="/events">← All gatherings</Link>
      <article className="event-detail-card">
        {event.status === 'cancelled' && <span className="cancelled-pill">Cancelled</span>}
        <p className="eyebrow">{club.clubName.toUpperCase()}</p>
        <h1>{event.title}</h1>
        <p className="event-detail-date">{formatEventDatePart(event.startsAt.toDate(), event.timezone, 'date')} · {formatEventDatePart(event.startsAt.toDate(), event.timezone, 'time')}</p>
        {event.endsAt && <p className="field-help">Until {formatEventDatePart(event.endsAt.toDate(), event.timezone, 'time')} ({event.timezone})</p>}
        <div className="event-detail-location"><span aria-hidden="true">⌖</span><div><strong>{event.venueName || 'Venue to be announced'}</strong>{event.venueAddress && <p>{event.venueAddress}</p>}{event.onlineDetails && <p>{event.onlineDetails}</p>}</div></div>
        {event.notes && <div className="event-notes"><h2>Gathering notes</h2><p>{event.notes}</p></div>}
        <p className="field-help">This event and its location are visible only to active members of this club.</p>
        {canManage && <div className="event-admin-actions"><Link className="button button-outline" to={`/events/${event.id}/edit`}>Edit event</Link>{event.status === 'scheduled' ? <button className="button button-soft" type="button" disabled={busy} onClick={() => void updateStatus('cancelled')}>Cancel event</button> : <button className="button button-soft" type="button" disabled={busy} onClick={() => void updateStatus('scheduled')}>Restore event</button>}<button className="text-button" type="button" disabled={busy} onClick={() => void removeEvent()}>Delete</button></div>}
        {error && <p className="auth-error" role="alert">{error}</p>}
      </article>
    </div>
  )
}

export function EventEditorPage({ services, club, currentUid }: { services: FirebaseServices; club: EventClub; currentUid: string }) {
  const { eventId } = useParams()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(Boolean(eventId))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [values, setValues] = useState<EventFormValues>({ title: '', startsAt: '', endsAt: '', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', venueName: '', venueAddress: '', onlineDetails: '', notes: '', status: 'scheduled' })
  const canManage = club.role === 'owner' || club.role === 'admin'

  useEffect(() => {
    if (!eventId) return
    return onSnapshot(doc(services.firestore, 'clubs', club.clubId, 'events', eventId), (snapshot) => {
      if (!snapshot.exists()) {
        setError('This event could not be found.')
        setLoading(false)
        return
      }
      const data = snapshot.data()
      const timezone = typeof data.timezone === 'string' ? data.timezone : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
      setValues({
        title: typeof data.title === 'string' ? data.title : '',
        startsAt: data.startsAt instanceof Timestamp ? toLocalDateTimeInput(data.startsAt.toDate(), timezone) : '',
        endsAt: data.endsAt instanceof Timestamp ? toLocalDateTimeInput(data.endsAt.toDate(), timezone) : '',
        timezone,
        venueName: typeof data.venueName === 'string' ? data.venueName : '',
        venueAddress: typeof data.venueAddress === 'string' ? data.venueAddress : '',
        onlineDetails: typeof data.onlineDetails === 'string' ? data.onlineDetails : '',
        notes: typeof data.notes === 'string' ? data.notes : '',
        status: data.status === 'cancelled' ? 'cancelled' : 'scheduled',
      })
      setLoading(false)
    }, () => {
      setError('This event is unavailable to your account.')
      setLoading(false)
    })
  }, [club.clubId, eventId, services.firestore])

  function updateField(field: keyof EventFormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const title = values.title.trim()
      const venueName = values.venueName.trim()
      const notes = values.notes.trim()
      const startsAtDate = values.startsAt ? parseZonedDateTimeInput(values.startsAt, values.timezone) : new Date(Number.NaN)
      const endsAtDate = values.endsAt ? parseZonedDateTimeInput(values.endsAt, values.timezone) : undefined
      if (!title || title.length > 120) throw new Error('Event title must be between 1 and 120 characters.')
      if (!values.startsAt || Number.isNaN(startsAtDate.getTime())) throw new Error('Choose a valid event date and time.')
      if (endsAtDate && (Number.isNaN(endsAtDate.getTime()) || endsAtDate < startsAtDate)) throw new Error('End time must be after the start time.')
      if (venueName.length > 160 || values.venueAddress.trim().length > 500 || values.onlineDetails.trim().length > 1000 || notes.length > 4000) {
        throw new Error('One or more event fields exceed the allowed length.')
      }
      if (!canManage) throw new Error('Only a club owner or admin can manage events.')

      const eventData = {
        title,
        startsAt: Timestamp.fromDate(startsAtDate),
        timezone: values.timezone,
        venueName,
        notes,
        status: values.status,
        updatedAt: serverTimestamp(),
      }

      if (eventId) {
        await updateDoc(doc(services.firestore, 'clubs', club.clubId, 'events', eventId), {
          ...eventData,
          endsAt: endsAtDate ? Timestamp.fromDate(endsAtDate) : deleteField(),
          venueAddress: values.venueAddress.trim() || deleteField(),
          onlineDetails: values.onlineDetails.trim() || deleteField(),
        })
        navigate(`/events/${eventId}`)
      } else {
        const created = await addDoc(collection(services.firestore, 'clubs', club.clubId, 'events'), {
          ...eventData,
          ...(endsAtDate ? { endsAt: Timestamp.fromDate(endsAtDate) } : {}),
          ...(values.venueAddress.trim() ? { venueAddress: values.venueAddress.trim() } : {}),
          ...(values.onlineDetails.trim() ? { onlineDetails: values.onlineDetails.trim() } : {}),
          hostUid: currentUid,
          createdBy: currentUid,
          createdAt: serverTimestamp(),
          status: 'scheduled',
        })
        navigate(`/events/${created.id}`)
      }
    } catch (cause) {
      setError(cause instanceof Error && !('code' in cause) ? cause.message : 'Could not save this event. Check the event details and your admin access.')
    } finally {
      setSaving(false)
    }
  }

  if (!canManage) return <div className="page-stack"><p className="auth-error" role="alert">Only a club owner or admin can manage events.</p><Link className="text-link" to="/events">← Back to events</Link></div>
  if (loading) return <p role="status" className="field-help">Loading event…</p>

  return (
    <div className="page-stack narrow-page">
      <div className="page-header"><div><p className="eyebrow">{eventId ? 'UPDATE THE PLAN' : 'MAKE A DATE'}</p><h1>{eventId ? 'Edit gathering' : 'Plan a gathering'}</h1><p className="page-intro">Event details are private to active members of {club.clubName}.</p></div></div>
      <form className="form-card" onSubmit={(event) => void handleSubmit(event)}>
        <label htmlFor="event-title">Event title</label>
        <input id="event-title" required maxLength={120} value={values.title} onChange={(event) => updateField('title', event.target.value)} placeholder="e.g. Monthly book discussion" />
        <label htmlFor="event-start">Starts</label>
        <input id="event-start" type="datetime-local" required value={values.startsAt} onChange={(event) => updateField('startsAt', event.target.value)} />
        <label htmlFor="event-end">Ends <span className="optional-label">OPTIONAL</span></label>
        <input id="event-end" type="datetime-local" value={values.endsAt} onChange={(event) => updateField('endsAt', event.target.value)} />
        <p className="field-help">Times are entered in your device timezone ({values.timezone}) and stored as timestamps.</p>
        <label htmlFor="event-venue">Venue name</label>
        <input id="event-venue" maxLength={160} value={values.venueName} onChange={(event) => updateField('venueName', event.target.value)} placeholder="e.g. Cedar & Sage Café" />
        <label htmlFor="event-address">Venue address or meetup details <span className="optional-label">OPTIONAL</span></label>
        <input id="event-address" maxLength={500} value={values.venueAddress} onChange={(event) => updateField('venueAddress', event.target.value)} placeholder="Private to active club members" />
        <label htmlFor="event-online">Online meeting details <span className="optional-label">OPTIONAL</span></label>
        <textarea id="event-online" rows={2} maxLength={1000} value={values.onlineDetails} onChange={(event) => updateField('onlineDetails', event.target.value)} placeholder="Meeting link or instructions" />
        <label htmlFor="event-notes">Notes <span className="optional-label">OPTIONAL</span></label>
        <textarea id="event-notes" rows={3} maxLength={4000} value={values.notes} onChange={(event) => updateField('notes', event.target.value)} placeholder="What should members know?" />
        {eventId && <><label htmlFor="event-status">Status</label><select id="event-status" value={values.status} onChange={(event) => updateField('status', event.target.value)}><option value="scheduled">Scheduled</option><option value="cancelled">Cancelled</option></select></>}
        {error && <p role="alert" className="auth-error">{error}</p>}
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : eventId ? 'Save changes' : 'Create event'}</button>
        <Link className="text-link back-link" to="/events">Cancel</Link>
      </form>
    </div>
  )
}
