import { useState } from 'react'
import { deleteDoc, doc, updateDoc } from 'firebase/firestore'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { canManageClub, friendlyError, memberName, useClubMembers, type ClubContext } from '../lib/club'
import { formatEventDatePart, formatEventTimeRange, hasEventStarted, isEventOver, type ClubEvent } from '../lib/events'
import type { FirebaseServices } from '../lib/firebase/client'
import { useConfirm } from '../ui/confirm'
import { Icon } from '../ui/Icon'
import { CalendarLinks } from './CalendarLinks'
import { useClubEvent } from './data'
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

/** Edit / cancel / restore / delete, for organisers. */
function OrganiserActions({ services, clubId, event }: { services: FirebaseServices; clubId: string; event: ClubEvent }) {
  const navigate = useNavigate()
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const eventRef = doc(services.firestore, 'clubs', clubId, 'events', event.id)

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (cause) {
      setError(friendlyError(cause, fallback))
    } finally {
      setBusy(false)
    }
  }

  async function cancelEvent() {
    if (!(await confirm({
      title: `Cancel “${event.title}”?`,
      message: 'Members will see it marked as cancelled. You can bring it back later if plans change.',
      confirmLabel: 'Yes, cancel it',
      cancelLabel: 'Keep it',
    }))) return
    await run(() => updateDoc(eventRef, eventStatusPayload('cancelled')), 'We couldn’t cancel this gathering. Please try again.')
  }

  async function removeEvent() {
    if (!(await confirm({
      title: `Delete “${event.title}”?`,
      message: 'This removes the gathering and everyone’s replies for good. It can’t be undone.',
      confirmLabel: 'Delete for good',
      cancelLabel: 'Keep it',
      danger: true,
    }))) return
    await run(async () => {
      await deleteDoc(eventRef)
      navigate('/events')
    }, 'We couldn’t delete this gathering. Please try again.')
  }

  return (
    <section className="ev-card ev-organiser" aria-labelledby="organiser-heading">
      <h2 id="organiser-heading">For organisers</h2>
      <div className="ev-actions">
        <Link className="button button-outline" to={`/events/${event.id}/edit`}><Icon name="edit" size={17} /> Edit gathering</Link>
        {event.status === 'scheduled'
          ? <button className="button button-soft" type="button" disabled={busy} onClick={() => void cancelEvent()}>Cancel gathering</button>
          : <button className="button button-soft" type="button" disabled={busy} onClick={() => void run(() => updateDoc(eventRef, eventStatusPayload('scheduled')), 'We couldn’t bring this gathering back. Please try again.')}>Restore gathering</button>}
        <button className="button ev-delete" type="button" disabled={busy} onClick={() => void removeEvent()}><Icon name="trash" size={17} /> Delete</button>
      </div>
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
      {canManage && <OrganiserActions services={services} clubId={club.clubId} event={event} />}
      <p className="ev-privacy"><Icon name="lock" size={15} /> Only members of {club.clubName} can see this gathering.</p>
    </div>
  )
}
