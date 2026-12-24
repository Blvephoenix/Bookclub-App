import { useState } from 'react'
import { collection, doc, writeBatch } from 'firebase/firestore'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { CommentThread } from '../comments/CommentThread'
import { removeCommentsAbout } from '../comments/data'
import { canManageClub, friendlyError, memberName, useClubMembers, type ClubContext } from '../lib/club'
import { formatEventDatePart, formatEventTimeRange, hasEventStarted, isEventOver, type ClubEvent } from '../lib/events'
import type { FirebaseServices } from '../lib/firebase/client'
import { notifyClub, useEmailEnabled } from '../lib/notify'
import { useConfirm } from '../ui/confirm'
import { Icon } from '../ui/Icon'
import { CalendarLinks } from './CalendarLinks'
import { useClubEvent, useClubEvents } from './data'
import { EventBook } from './EventBook'
import { EventRecap } from './EventRecap'
import { LinkedText } from './LinkedText'
import { eventStatusPayload } from './payloads'
import { RsvpSection } from './RsvpSection'
import { useRsvp } from './useRsvp'
import { WhoIsComing } from './WhoIsComing'

type PageProps = { services: FirebaseServices; club: ClubContext; currentUid: string }

function BackLink() {
  return <Link className="ev-back" to="/events"><Icon name="arrowLeft" size={18} /> All gatherings</Link>
}

/** Edit / cancel / restore / delete, for organizers. Repeating gatherings can be handled one at a time or from here on. */
function OrganizerActions({ services, clubId, event }: { services: FirebaseServices; clubId: string; event: ClubEvent }) {
  const navigate = useNavigate()
  const confirm = useConfirm()
  const emailEnabled = useEmailEnabled(services, clubId)
  const { events } = useClubEvents(services, clubId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const eventsRef = collection(services.firestore, 'clubs', clubId, 'events')
  const later = event.seriesId ? (events ?? []).filter((other) => other.seriesId === event.seriesId && other.startsAt.getTime() > event.startsAt.getTime()) : []
  const laterScheduled = later.filter((other) => other.status === 'scheduled')
  const over = hasEventStarted(event, Date.now())
  const dates = (count: number) => (count === 1 ? '1 later date' : `${count} later dates`)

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

  async function setStatus(status: 'scheduled' | 'cancelled', targets: ClubEvent[]) {
    const batch = writeBatch(services.firestore)
    for (const target of targets) batch.update(doc(eventsRef, target.id), eventStatusPayload(status))
    await batch.commit()
    if (emailEnabled && !over) setNotice(await notifyClub(services, clubId, status === 'cancelled' ? 'eventCancelled' : 'eventRestored', event.id, targets.length > 1))
  }

  async function cancelEvent(targets: ClubEvent[]) {
    if (!(await confirm({
      title: targets.length > 1 ? `Cancel “${event.title}” from here on?` : `Cancel “${event.title}”?`,
      message: `${targets.length > 1 ? `This date and ${dates(targets.length - 1)} will be marked as cancelled.` : 'Members will see it marked as cancelled.'}${emailEnabled && !over ? ' Everyone will get an email.' : ''} You can bring it back later if plans change.`,
      confirmLabel: 'Yes, cancel',
      cancelLabel: 'Keep it',
    }))) return
    await run(() => setStatus('cancelled', targets), 'We couldn’t cancel this gathering. Please try again.')
  }

  async function removeEvent(targets: ClubEvent[]) {
    if (!(await confirm({
      title: targets.length > 1 ? `Delete “${event.title}” from here on?` : `Delete “${event.title}”?`,
      message: `This removes ${targets.length > 1 ? `this date and ${dates(targets.length - 1)}` : 'the gathering'}, with everyone’s replies and comments, for good. It can’t be undone, and nobody is told. To let people know, cancel instead.`,
      confirmLabel: 'Delete for good',
      cancelLabel: 'Keep it',
      danger: true,
    }))) return
    await run(async () => {
      for (const target of targets) await removeCommentsAbout(services, clubId, `events/${target.id}`)
      const batch = writeBatch(services.firestore)
      for (const target of targets) batch.delete(doc(eventsRef, target.id))
      await batch.commit()
      navigate('/events')
    }, 'We couldn’t delete this gathering. Please try again.')
  }

  return (
    <section className="ev-card ev-organizer" aria-labelledby="organizer-heading">
      <h2 id="organizer-heading">For organizers</h2>
      <div className="ev-actions">
        <Link className="button button-outline" to={`/events/${event.id}/edit`}><Icon name="edit" size={17} /> Edit gathering</Link>
        {event.status === 'scheduled'
          ? <button className="button button-soft" type="button" disabled={busy} onClick={() => void cancelEvent([event])}>Cancel gathering</button>
          : <button className="button button-soft" type="button" disabled={busy} onClick={() => void run(() => setStatus('scheduled', [event]), 'We couldn’t bring this gathering back. Please try again.')}>Bring it back</button>}
        <button className="button ev-delete" type="button" disabled={busy} onClick={() => void removeEvent([event])}><Icon name="trash" size={17} /> Delete</button>
      </div>
      {later.length > 0 && (
        <div className="ev-series">
          <p className="ev-muted"><Icon name="repeat" size={16} /> This repeats: there {later.length === 1 ? 'is 1 later date' : `are ${later.length} later dates`}.</p>
          <div className="ev-actions">
            {event.status === 'scheduled' && laterScheduled.length > 0 && <button className="button button-outline" type="button" disabled={busy} onClick={() => void cancelEvent([event, ...laterScheduled])}>Cancel this and later dates</button>}
            <button className="button ev-delete" type="button" disabled={busy} onClick={() => void removeEvent([event, ...later])}>Delete this and later dates</button>
          </div>
        </div>
      )}
      {notice && <p className="ev-success" role="status"><Icon name="check" size={16} /> {notice}</p>}
      {error && <p className="ev-error" role="alert">{error}</p>}
    </section>
  )
}

function EventReplies({ services, club, currentUid, event, started }: PageProps & { event: ClubEvent; started: boolean }) {
  const rsvp = useRsvp(services, club.clubId, event.id, currentUid)
  const members = useClubMembers(services, club.clubId)
  return (
    <>
      <RsvpSection rsvp={rsvp} started={started} />
      <WhoIsComing rsvps={rsvp.rsvps} members={members} currentUid={currentUid} past={started} />
    </>
  )
}

/** One gathering: details, reply buttons, who's coming, calendar links and the recap. */
export function EventDetailPage({ services, club, currentUid }: PageProps) {
  const { eventId } = useParams()
  const { event, loaded, error } = useClubEvent(services, club.clubId, eventId)
  const members = useClubMembers(services, club.clubId)
  const [now] = useState(() => Date.now())
  const canManage = canManageClub(club)
  const notice = (useLocation().state as { notice?: string } | null)?.notice

  if (!loaded) return <p role="status" className="ev-muted gatherings">Loading gathering…</p>
  if (!event) {
    return (
      <div className="page-stack narrow-page gatherings">
        <BackLink />
        <p className="ev-error" role="alert">{error ?? 'We couldn’t find this gathering. It may have been removed.'}</p>
      </div>
    )
  }

  const cancelled = event.status === 'cancelled'
  const started = hasEventStarted(event, now)

  return (
    <div className="page-stack narrow-page gatherings">
      <BackLink />
      {notice && <p className="ev-success" role="status"><Icon name="check" size={16} /> {notice}</p>}
      <article className={`ev-card ev-detail${cancelled ? ' is-cancelled' : ''}`}>
        {cancelled && <p className="ev-cancelled-banner" role="status"><Icon name="info" size={18} /> This gathering has been cancelled.</p>}
        <p className="eyebrow">{club.clubName.toUpperCase()}</p>
        <h1>{event.title}</h1>
        <dl className="ev-facts">
          <div>
            <dt><Icon name="calendar" size={20} /><span className="visually-hidden">When</span></dt>
            <dd><strong>{formatEventDatePart(event.startsAt, event.timezone, 'date')}</strong><span>{formatEventTimeRange(event)}</span></dd>
          </div>
          <div>
            <dt><Icon name="mapPin" size={20} /><span className="visually-hidden">Where</span></dt>
            <dd>
              <strong>{event.venueName || (event.onlineDetails ? 'Online' : 'Place to be announced')}</strong>
              {event.venueAddress && <span className="ev-pre"><LinkedText text={event.venueAddress} /></span>}
              {event.onlineDetails && <span className="ev-pre"><span className="ev-label">Joining online</span><LinkedText text={event.onlineDetails} /></span>}
            </dd>
          </div>
          {event.hostUid && (
            <div>
              <dt><Icon name="user" size={20} /><span className="visually-hidden">Host</span></dt>
              <dd><strong>Hosted by {memberName(members, event.hostUid, members ? 'a former member' : '…')}</strong></dd>
            </div>
          )}
        </dl>

        {event.bookId && <EventBook services={services} clubId={club.clubId} bookId={event.bookId} />}
        {event.bringNote && <div className="ev-note"><h2><Icon name="gift" size={18} /> What to bring</h2><p className="ev-prose"><LinkedText text={event.bringNote} /></p></div>}
        {event.notes && <div className="ev-note"><h2>Good to know</h2><p className="ev-prose"><LinkedText text={event.notes} /></p></div>}

        {!cancelled && !isEventOver(event, now) && <CalendarLinks event={event} />}
        {error && <p className="ev-error" role="alert">{error}</p>}
      </article>

      {!cancelled && <EventReplies services={services} club={club} currentUid={currentUid} event={event} started={started} />}
      {!cancelled && started && (canManage || event.recap) && <EventRecap key={event.id} services={services} clubId={club.clubId} event={event} canManage={canManage} />}
      <CommentThread services={services} club={club} currentUid={currentUid} target={`events/${event.id}`} title="Comments" placeholder={started ? 'How was it?' : 'Questions, rides, running late…'} />
      {canManage && <OrganizerActions key={event.id} services={services} clubId={club.clubId} event={event} />}
      <p className="ev-privacy"><Icon name="lock" size={15} /> Only members of {club.clubName} can see this gathering.</p>
    </div>
  )
}
