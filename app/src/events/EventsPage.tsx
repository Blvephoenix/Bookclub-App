import { useState } from 'react'
import { Link } from 'react-router-dom'
import { canManageClub, memberName, useClubMembers, type ClubContext, type ClubMember } from '../lib/club'
import { formatEventDatePart, formatEventTimeRange, splitEvents, type ClubEvent } from '../lib/events'
import type { FirebaseServices } from '../lib/firebase/client'
import { countRsvps, myRsvpLabel } from '../lib/rsvp'
import { Icon } from '../ui/Icon'
import { useClubEvents, useEventRsvps } from './data'
import { DatePollCard, StartDatePollForm, useOpenDatePolls } from './DatePolls'

type PageProps = { services: FirebaseServices; club: ClubContext; currentUid: string }

/** Going count and the member's own reply, for one upcoming gathering. */
function CardReplies({ services, clubId, eventId, currentUid }: { services: FirebaseServices; clubId: string; eventId: string; currentUid: string }) {
  const { rsvps } = useEventRsvps(services, clubId, eventId)
  if (!rsvps) return null
  const going = countRsvps(rsvps).going
  const mine = rsvps.find((rsvp) => rsvp.uid === currentUid)
  return (
    <>
      <li className="chip"><Icon name="users" size={15} /> {going} going</li>
      {mine
        ? <li className={`chip ${mine.status === 'going' ? 'ev-chip-going' : mine.status === 'maybe' ? 'chip-lilac' : 'chip-warn'}`}>{mine.status === 'going' && <Icon name="check" size={15} />}{myRsvpLabel(mine.status)}</li>
        : <li className="chip chip-peach">Please reply</li>}
    </>
  )
}

function EventCard({ services, clubId, event, members, currentUid, past }: {
  services: FirebaseServices
  clubId: string
  event: ClubEvent
  members: ClubMember[] | null
  currentUid: string
  past: boolean
}) {
  const cancelled = event.status === 'cancelled'
  const showChips = cancelled || (!past) || Boolean(event.recap)
  return (
    <li className={`ev-list-card${cancelled ? ' is-cancelled' : ''}`}>
      <div className="ev-date-tile" aria-hidden="true">
        <span>{formatEventDatePart(event.startsAt, event.timezone, 'month')}</span>
        <strong>{formatEventDatePart(event.startsAt, event.timezone, 'day')}</strong>
      </div>
      <div className="ev-list-copy">
        <h2><Link className="ev-card-link" to={`/events/${event.id}`}>{event.title}</Link></h2>
        <p><Icon name="clock" size={16} /> <span>{formatEventDatePart(event.startsAt, event.timezone, 'date')} · {formatEventTimeRange(event)}</span></p>
        <p><Icon name="mapPin" size={16} /> <span>{event.venueName || (event.onlineDetails ? 'Online' : 'Place to be announced')}</span></p>
        {event.hostUid && <p><Icon name="user" size={16} /> <span>Hosted by {memberName(members, event.hostUid, members ? 'a former member' : '…')}</span></p>}
        {showChips && (
          <ul className="chip-list ev-card-chips">
            {cancelled && <li className="chip chip-warn">Cancelled</li>}
            {!cancelled && !past && <CardReplies services={services} clubId={clubId} eventId={event.id} currentUid={currentUid} />}
            {!cancelled && past && event.recap && <li className="chip chip-lilac"><Icon name="bookOpen" size={15} /> Recap available</li>}
          </ul>
        )}
      </div>
      <Icon name="chevronRight" size={22} className="ev-card-arrow" />
    </li>
  )
}

/** The list of upcoming and past gatherings. */
export function EventsPage({ services, club, currentUid }: PageProps) {
  const { events, error } = useClubEvents(services, club.clubId)
  const members = useClubMembers(services, club.clubId)
  const [view, setView] = useState<'upcoming' | 'past'>('upcoming')
  const [now] = useState(() => Date.now())
  const canManage = canManageClub(club)
  const datePolls = useOpenDatePolls(services, club.clubId)
  const [asking, setAsking] = useState(false)
  const [notice, setNotice] = useState('')
  const { upcoming, past } = splitEvents(events ?? [], now)
  const visible = view === 'upcoming' ? upcoming : past

  return (
    <div className="page-stack gatherings">
      <div className="page-header">
        <div>
          <p className="eyebrow">MAKE A DATE</p>
          <h1>Gatherings</h1>
          <p className="page-intro">When and where {club.clubName} is meeting. Tap a gathering to say whether you’re coming.</p>
        </div>
        {canManage && (
          <div className="button-row">
            {!asking && <button className="button button-outline" type="button" onClick={() => { setAsking(true); setNotice('') }}><Icon name="calendar" size={18} /> Find a date</button>}
            <Link className="button button-primary" to="/events/new"><Icon name="plus" size={18} /> Plan a gathering</Link>
          </div>
        )}
      </div>
      {asking && <StartDatePollForm services={services} club={club} currentUid={currentUid} onDone={(message) => { setAsking(false); setNotice(message) }} />}
      {notice && <p className="ev-success" role="status"><Icon name="check" size={16} /> {notice}</p>}
      {datePolls?.map((poll) => <DatePollCard key={poll.id} services={services} club={club} currentUid={currentUid} members={members} canManage={canManage} poll={poll} />)}

      <div className="ev-tabs" role="group" aria-label="Which gatherings to show">
        <button type="button" aria-pressed={view === 'upcoming'} className={view === 'upcoming' ? 'is-active' : ''} onClick={() => setView('upcoming')}>Upcoming{events ? ` (${upcoming.length})` : ''}</button>
        <button type="button" aria-pressed={view === 'past'} className={view === 'past' ? 'is-active' : ''} onClick={() => setView('past')}>Past{events ? ` (${past.length})` : ''}</button>
      </div>

      {error && <p className="ev-error" role="alert">{error}</p>}
      {events === null ? (
        <p role="status" className="ev-muted">Loading gatherings…</p>
      ) : visible.length > 0 ? (
        <ul className="ev-list" aria-label={view === 'upcoming' ? 'Upcoming gatherings' : 'Past gatherings'}>
          {visible.map((event) => (
            <EventCard key={event.id} services={services} clubId={club.clubId} event={event} members={members} currentUid={currentUid} past={view === 'past'} />
          ))}
        </ul>
      ) : !error && (
        <section className="ev-card ev-empty">
          <span className="ev-empty-icon" aria-hidden="true"><Icon name="calendar" size={26} /></span>
          <h2>{view === 'upcoming' ? 'No gatherings planned yet.' : 'No past gatherings yet.'}</h2>
          <p>{view === 'upcoming'
            ? canManage ? 'Pick a day and a place for your next get-together.' : 'When your organizers plan the next get-together, it will show up here.'
            : 'After a gathering has happened you’ll find it here, along with a recap if one was written.'}</p>
          {view === 'upcoming' && canManage && <Link className="button button-primary" to="/events/new"><Icon name="plus" size={18} /> Plan a gathering</Link>}
        </section>
      )}
      <p className="ev-privacy"><Icon name="lock" size={15} /> Only members of {club.clubName} can see these details.</p>
    </div>
  )
}
