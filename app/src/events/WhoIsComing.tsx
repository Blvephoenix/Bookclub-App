import type { ClubMember } from '../lib/club'
import { groupRsvps, rsvpSummary, type Rsvp, type RsvpPerson } from '../lib/rsvp'
import { MemberAvatar } from './MemberAvatar'

function PersonList({ title, people, currentUid }: { title: string; people: Array<RsvpPerson<ClubMember>>; currentUid: string }) {
  if (people.length === 0) return null
  return (
    <div className="ev-who-group">
      <h3>{title} <span className="ev-count">({people.length})</span></h3>
      <ul className="ev-people">
        {people.map(({ member, bringing }) => (
          <li key={member.uid}>
            <MemberAvatar member={member} />
            <span className="ev-person-text">
              <span className="ev-person-name">{member.displayName}{member.uid === currentUid && <span className="ev-you"> (you)</span>}</span>
              {bringing && <span className="ev-person-bringing"> — {bringing}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Grouped list of replies with names, photos and what each person is bringing. */
export function WhoIsComing({ rsvps, members, currentUid, past }: {
  rsvps: Rsvp[] | null
  members: ClubMember[] | null
  currentUid: string
  /** The gathering has started, so word it in the past tense. */
  past: boolean
}) {
  const loading = rsvps === null || members === null
  const groups = loading ? null : groupRsvps(rsvps, members)
  const counts = groups ? { going: groups.going.length, maybe: groups.maybe.length, no: groups.no.length } : null
  const nobody = counts !== null && counts.going + counts.maybe + counts.no === 0

  return (
    <section className="ev-card" aria-labelledby="who-is-coming-heading">
      <div className="ev-card-heading">
        <h2 id="who-is-coming-heading">{past ? 'Who came' : 'Who’s coming'}</h2>
        {counts && <p className="ev-summary">{rsvpSummary(counts)}</p>}
      </div>
      {loading && <p className="ev-muted" role="status">Loading replies…</p>}
      {groups && (
        <>
          {nobody && <p className="ev-muted">{past ? 'Nobody replied to this one.' : 'No one has replied yet. Be the first!'}</p>}
          <PersonList title={past ? 'Said they were going' : 'Going'} people={groups.going} currentUid={currentUid} />
          <PersonList title="Maybe" people={groups.maybe} currentUid={currentUid} />
          <PersonList title="Can’t make it" people={groups.no} currentUid={currentUid} />
          {!past && groups.waiting.length > 0 && (
            <p className="ev-waiting"><span className="ev-waiting-label">Haven’t replied yet:</span> {groups.waiting.map((member) => member.displayName).join(', ')}</p>
          )}
        </>
      )}
    </section>
  )
}
