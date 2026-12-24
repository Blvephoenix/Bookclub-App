import { useMemo, type ReactNode } from 'react'
import type { Timestamp } from 'firebase/firestore'
import { Link } from 'react-router-dom'
import { canManageClub, daysUntilBirthday, formatBirthday, memberName, useClubDoc, useClubMembers, useClubPeople } from '../lib/club'
import { formatEventDatePart } from '../lib/events'
import { profileCompleteness } from '../lib/members'
import { useClubCollection } from '../lib/useCollection'
import { useLatestComments } from '../comments/data'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import type { PageProps } from './types'

type BookDoc = { id: string; title: string; authors: string[]; coverURL?: string }
type EntryDoc = { id: string; bookId: string; readAt?: Timestamp }
type EventDoc = { id: string; title: string; startsAt?: Timestamp; timezone: string; venueName: string; status: string; hostUid?: string }
type IdeaDoc = { id: string; bookId: string; recommendedBy: string; status: string; createdAt?: Timestamp }
type PollDoc = { id: string; title: string; status: string }

function Cover({ book }: { book?: BookDoc }) {
  if (book?.coverURL) return <img className="home-cover" src={book.coverURL} alt="" loading="lazy" referrerPolicy="no-referrer" />
  return <span className="home-cover home-cover-blank" aria-hidden="true"><Icon name="book" size={26} /></span>
}

export function ClubHomePage({ services, club, currentUid, firstName, rsvp, dateNudge }: PageProps & { firstName: string; rsvp?: (eventId: string) => ReactNode; dateNudge?: ReactNode }) {
  const clubDoc = useClubDoc(services, club.clubId)
  const members = useClubMembers(services, club.clubId)
  const people = useClubPeople(services, club.clubId)
  const books = useClubCollection<BookDoc>(services, club.clubId, 'books')
  const entries = useClubCollection<EntryDoc>(services, club.clubId, 'readingHistory')
  const events = useClubCollection<EventDoc>(services, club.clubId, 'events')
  const ideas = useClubCollection<IdeaDoc>(services, club.clubId, 'recommendations')
  const polls = useClubCollection<PollDoc>(services, club.clubId, 'polls')
  const comments = useLatestComments(services, club.clubId, 4)
  const canManage = canManageClub(club)

  const bookById = useMemo(() => new Map((books ?? []).map((book) => [book.id, book])), [books])
  const currentBook = clubDoc?.currentBookId ? bookById.get(clubDoc.currentBookId) : undefined
  const lastRead = useMemo(() => [...(entries ?? [])].sort((a, b) => (b.readAt?.toMillis() ?? 0) - (a.readAt?.toMillis() ?? 0))[0], [entries])
  const nextEvent = useMemo(() => {
    const now = Date.now()
    return (events ?? [])
      .filter((event) => event.status === 'scheduled' && event.startsAt && event.startsAt.toMillis() >= now - 3 * 3_600_000)
      .sort((a, b) => a.startsAt!.toMillis() - b.startsAt!.toMillis())[0]
  }, [events])
  const birthdays = useMemo(() => [...(members ?? []), ...(people ?? [])]
    .filter((member) => member.birthdayMonth && member.birthdayDay)
    .map((member) => ({ member, days: daysUntilBirthday(member.birthdayMonth!, member.birthdayDay!) }))
    .filter((item) => item.days <= 45)
    .sort((a, b) => a.days - b.days)
    .slice(0, 4), [members, people])
  // The person having the birthday doesn't need to be told to buy themself something.
  const soon = birthdays.find((item) => item.days <= 7 && item.member.uid !== currentUid)
  const openPoll = (polls ?? []).find((poll) => poll.status === 'open')
  const latestIdeas = useMemo(() => [...(ideas ?? [])]
    .filter((idea) => idea.status === 'suggested' || idea.status === 'shortlisted')
    .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0))
    .slice(0, 3), [ideas])
  const me = members?.find((member) => member.uid === currentUid)
  const completeness = me ? profileCompleteness(me) : null
  const booksThisYear = (entries ?? []).filter((entry) => entry.readAt?.toDate().getUTCFullYear() === new Date().getFullYear()).length

  const setupSteps = canManage && members && events && books ? [
    { done: members.length > 1, label: 'Invite your members', to: '/settings' },
    { done: events.length > 0, label: 'Plan your first gathering', to: '/events/new' },
    { done: Boolean(clubDoc?.currentBookId) || books.length > 0, label: 'Add the book you’re reading', to: '/books/current' },
  ] : []
  // Only talk about things that still exist, so every line leads somewhere.
  const conversation = comments.flatMap((comment) => {
    const [kind, id] = comment.target.split('/')
    const title = kind === 'books' ? bookById.get(id)?.title : events?.find((event) => event.id === id)?.title
    return title ? [{ ...comment, title }] : []
  }).slice(0, 3)
  const showSetup = setupSteps.some((step) => !step.done)

  return (
    <div className="page-stack home-page">
      <div className="welcome-row">
        <div>
          <p className="eyebrow">{club.clubName.toUpperCase()}</p>
          <h1>Hello, <em>{firstName}.</em></h1>
          {clubDoc?.description && <p className="page-intro">{clubDoc.description}</p>}
        </div>
      </div>

      {showSetup && (
        <section className="list-card setup-card" aria-label="Getting started">
          <div className="list-card-heading"><h2>Get your club set up</h2></div>
          <ol className="setup-steps">
            {setupSteps.map((step) => (
              <li key={step.label} className={step.done ? 'is-done' : ''}>
                <span className="setup-check" aria-hidden="true">{step.done && <Icon name="check" size={14} />}</span>
                {step.done ? <span>{step.label}</span> : <Link to={step.to}>{step.label} <Icon name="arrowRight" size={14} /></Link>}
                {step.done && <span className="visually-hidden"> (done)</span>}
              </li>
            ))}
          </ol>
        </section>
      )}

      {completeness && completeness.filled < 2 && (
        <Link className="nudge-card" to="/profile">
          <Icon name="gift" size={22} />
          <span><strong>Add your favorites and gift ideas</strong><small>It takes two minutes and helps your friends get to know you.</small></span>
          <Icon name="chevronRight" size={18} />
        </Link>
      )}

      <div className="home-columns">
        <section className="list-card home-reading">
          <p className="eyebrow">{currentBook ? 'WE’RE READING' : 'OUR LATEST READ'}</p>
          {books === null || entries === null ? <p className="field-help" role="status">Loading…</p> : currentBook ? (
            <div className="home-book">
              <Cover book={currentBook} />
              <div>
                <h2>{currentBook.title}</h2>
                <p>{currentBook.authors.join(', ')}</p>
                <Link className="button button-soft" to={`/books/${currentBook.id}`}>Open book <Icon name="arrowRight" size={14} /></Link>
              </div>
            </div>
          ) : lastRead && bookById.get(lastRead.bookId) ? (
            <div className="home-book">
              <Cover book={bookById.get(lastRead.bookId)} />
              <div>
                <h2>{bookById.get(lastRead.bookId)!.title}</h2>
                <p>{bookById.get(lastRead.bookId)!.authors.join(', ')}</p>
                <Link className="button button-soft" to="/books">See all our books <Icon name="arrowRight" size={14} /></Link>
              </div>
            </div>
          ) : (
            <div className="home-empty">
              <p>No book chosen yet.</p>
              <Link className="button button-soft" to={canManage ? '/books/current' : '/recommendations/new'}>{canManage ? 'Pick a book' : 'Suggest a book'}</Link>
            </div>
          )}
        </section>

        <section className="list-card home-event">
          <p className="eyebrow">NEXT GATHERING</p>
          {events === null ? <p className="field-help" role="status">Loading…</p> : nextEvent ? (
            <>
              <div className="home-event-top">
                <div className="event-date event-date-small" aria-hidden="true">
                  <span>{formatEventDatePart(nextEvent.startsAt!.toDate(), nextEvent.timezone, 'month')}</span>
                  <strong>{formatEventDatePart(nextEvent.startsAt!.toDate(), nextEvent.timezone, 'day')}</strong>
                </div>
                <div>
                  <h2><Link to={`/events/${nextEvent.id}`}>{nextEvent.title}</Link></h2>
                  <p><Icon name="clock" size={15} /> {formatEventDatePart(nextEvent.startsAt!.toDate(), nextEvent.timezone, 'date')} · {formatEventDatePart(nextEvent.startsAt!.toDate(), nextEvent.timezone, 'time')}</p>
                  {nextEvent.venueName && <p><Icon name="mapPin" size={15} /> {nextEvent.venueName}</p>}
                  {nextEvent.hostUid && members && members.some((member) => member.uid === nextEvent.hostUid) && <p><Icon name="user" size={15} /> Hosted by {memberName(members, nextEvent.hostUid)}</p>}
                </div>
              </div>
              {rsvp?.(nextEvent.id)}
              <Link className="text-link" to={`/events/${nextEvent.id}`}>See details <Icon name="arrowRight" size={13} /></Link>
            </>
          ) : (
            <div className="home-empty">
              <p>Nothing on the calendar yet.</p>
              {canManage && <Link className="button button-soft" to="/events/new"><Icon name="plus" size={16} /> Plan a gathering</Link>}
            </div>
          )}
        </section>
      </div>

      {soon && (
        <Link className="nudge-card" to={`/members/${soon.member.uid}`}>
          <Icon name="cake" size={22} />
          <span><strong>{soon.member.displayName}’s birthday is {soon.days === 0 ? 'today' : soon.days === 1 ? 'tomorrow' : `in ${soon.days} days`}</strong><small>See their gift ideas, and who’s getting what.</small></span>
          <Icon name="chevronRight" size={18} />
        </Link>
      )}
      {dateNudge}
      {openPoll && (
        <Link className="nudge-card nudge-vote" to="/recommendations">
          <Icon name="vote" size={22} />
          <span><strong>{openPoll.title}</strong><small>A vote is open — have your say.</small></span>
          <Icon name="chevronRight" size={18} />
        </Link>
      )}

      {conversation.length > 0 && (
        <section className="list-card">
          <div className="list-card-heading"><h2><Icon name="message" size={20} /> What people are saying</h2></div>
          <ul className="home-list home-comments">
            {conversation.map((comment) => (
              <li key={comment.id}>
                <Avatar name={memberName(members, comment.uid)} photoURL={members?.find((member) => member.uid === comment.uid)?.photoURL} size="small" />
                <span>
                  <small><strong>{memberName(members, comment.uid)}</strong> on <Link to={`/${comment.target}#comments`}>{comment.title}</Link></small>
                  <span className="home-comment-text">{comment.spoiler ? 'Contains spoilers. Open to read.' : comment.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="home-columns">
        <section className="list-card">
          <div className="list-card-heading"><h2><Icon name="cake" size={20} /> Birthdays coming up</h2></div>
          {members === null ? <p className="field-help" role="status">Loading…</p> : birthdays.length > 0 ? (
            <ul className="home-list">
              {birthdays.map(({ member, days }) => (
                <li key={member.uid}>
                  <Avatar name={member.displayName} photoURL={member.photoURL} size="small" />
                  <span><strong>{member.displayName}</strong><small>{formatBirthday(member.birthdayMonth, member.birthdayDay)} · {days === 0 ? 'today!' : days === 1 ? 'tomorrow' : `in ${days} days`}</small></span>
                  {member.uid !== currentUid && <Link className="text-link" to={`/members/${member.uid}`}>Gift ideas</Link>}
                </li>
              ))}
            </ul>
          ) : <p className="field-help">No birthdays in the next few weeks. Members can add theirs on their profile.</p>}
        </section>

        <section className="list-card">
          <div className="list-card-heading"><h2><Icon name="lightbulb" size={20} /> Latest book ideas</h2><Link className="text-link" to="/recommendations">See all</Link></div>
          {ideas === null || books === null ? <p className="field-help" role="status">Loading…</p> : latestIdeas.length > 0 ? (
            <ul className="home-list">
              {latestIdeas.map((idea) => (
                <li key={idea.id}>
                  <Icon name="book" size={18} />
                  <span><strong>{bookById.get(idea.bookId)?.title ?? 'A book'}</strong><small>from {memberName(members, idea.recommendedBy, 'a former member')}</small></span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="home-empty"><p>No ideas yet.</p><Link className="button button-soft" to="/recommendations/new"><Icon name="plus" size={16} /> Suggest a book</Link></div>
          )}
        </section>
      </div>

      <section className="home-stats" aria-label="Club at a glance">
        <Link to="/year"><strong>{booksThisYear}</strong><span>{booksThisYear === 1 ? 'book' : 'books'} read this year</span></Link>
        <Link to="/members"><strong>{members?.length ?? '–'}</strong><span>{members?.length === 1 ? 'member' : 'members'}</span></Link>
        <Link to="/books"><strong>{entries?.length ?? '–'}</strong><span>books read together</span></Link>
      </section>
    </div>
  )
}
