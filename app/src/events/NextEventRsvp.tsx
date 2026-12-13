import type { ClubContext } from '../lib/club'
import type { FirebaseServices } from '../lib/firebase/client'
import { countRsvps, myRsvpLabel, rsvpSummary } from '../lib/rsvp'
import { RsvpButtons } from './RsvpButtons'
import { useRsvp } from './useRsvp'

/**
 * Compact reply buttons for one gathering, for use outside the gathering page
 * (for example on Home under "Next gathering"). Shows the member's current
 * choice and how many people are going.
 */
export function NextEventRsvp({ services, club, currentUid, eventId }: {
  services: FirebaseServices
  club: ClubContext
  currentUid: string
  eventId: string
}) {
  const rsvp = useRsvp(services, club.clubId, eventId, currentUid)
  const counts = rsvp.rsvps ? countRsvps(rsvp.rsvps) : null

  return (
    <div className="rsvp-compact">
      <p className="rsvp-compact-label">Will you be there?</p>
      <RsvpButtons compact label="Will you be there?" value={rsvp.mine?.status ?? null} disabled={rsvp.rsvps === null} onChange={(status) => void rsvp.choose(status)} />
      <p className="rsvp-compact-status" role="status">
        {rsvp.rsvps === null
          ? 'Loading replies…'
          : rsvp.saving
            ? 'Saving your reply…'
            : [rsvp.mine ? myRsvpLabel(rsvp.mine.status) : '', counts && (counts.going || counts.maybe) ? rsvpSummary({ ...counts, no: 0 }) : ''].filter(Boolean).join(' · ')}
      </p>
      {rsvp.error && <p className="ev-error" role="alert">{rsvp.error}</p>}
    </div>
  )
}
