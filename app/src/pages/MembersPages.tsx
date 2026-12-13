import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { daysUntilBirthday, formatBirthday, useClubMembers, type ClubMember } from '../lib/club'
import { profileCompleteness } from '../lib/members'
import { AiAssist } from '../ui/AiAssist'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import type { PageProps } from './types'

const roleLabels = { owner: 'Organizer', admin: 'Co-organizer', member: 'Member' } as const

function searchableText(member: ClubMember): string {
  return [
    member.displayName, member.about, member.sharedLocationLabel ?? '',
    ...member.favoriteAuthors, ...member.favoriteBooks, ...member.genres, ...member.hobbies,
    ...member.favoriteTreats, ...member.favoriteDrinks, ...member.favoriteStores, ...member.wishlist,
  ].join(' ').toLowerCase()
}

export function MemberDirectoryPage({ services, club, currentUid }: PageProps) {
  const members = useClubMembers(services, club.clubId)
  const [search, setSearch] = useState('')
  const term = search.trim().toLowerCase()
  const visible = (members ?? []).filter((member) => !term || searchableText(member).includes(term))

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <p className="eyebrow">THE PEOPLE BEHIND THE PAGES</p>
          <h1>Members</h1>
          <p className="page-intro">Get to know everyone in {club.clubName} — what they love to read, and what makes a good gift.</p>
        </div>
        <Link className="button button-outline" to="/profile"><Icon name="edit" size={16} /> Edit my profile</Link>
      </div>
      <div className="search-field">
        <Icon name="search" size={18} />
        <input type="search" aria-label="Search members" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name, interest, or favorite treat" />
      </div>
      {members === null ? <p role="status" className="field-help">Loading members…</p> : visible.length > 0 ? (
        <ul className="people-grid" aria-label="Club members">
          {visible.map((member) => <li key={member.uid}><MemberCard member={member} isSelf={member.uid === currentUid} /></li>)}
        </ul>
      ) : (
        <section className="list-card empty-state-card">
          <div className="empty-illustration" aria-hidden="true"><Icon name="users" size={26} /></div>
          <h2>{members.length === 0 ? 'No members yet.' : 'Nobody matches that search.'}</h2>
          <p>{members.length === 0 ? 'Invite a few readers to get started.' : 'Try a different name or interest.'}</p>
        </section>
      )}
      <p className="privacy-note"><Icon name="lock" size={14} /> Profiles are only visible to members of this club.</p>
    </div>
  )
}

function MemberCard({ member, isSelf }: { member: ClubMember; isSelf: boolean }) {
  const birthday = formatBirthday(member.birthdayMonth, member.birthdayDay)
  const tastes = [...member.genres, ...member.hobbies].slice(0, 4)
  const { filled } = profileCompleteness(member)
  return (
    <Link className="person-card" to={`/members/${member.uid}`} aria-label={`${member.displayName}’s profile`}>
      <Avatar name={member.displayName} photoURL={member.photoURL} size="large" />
      <div className="person-card-body">
        <div className="person-card-title">
          <h2>{member.displayName}</h2>
          {isSelf && <span className="you-chip">You</span>}
          {member.role !== 'member' && <span className={`member-role role-${member.role}`}>{roleLabels[member.role]}</span>}
        </div>
        {member.about && <p className="person-about">{member.about}</p>}
        {birthday && <p className="person-meta"><Icon name="cake" size={15} /> {birthday}</p>}
        {tastes.length > 0 && <ul className="chip-list">{tastes.map((item) => <li className="chip" key={item}>{item}</li>)}</ul>}
        {filled === 0 && <p className="person-empty">{isSelf ? 'Your profile is empty — tap to add a few details.' : 'Hasn’t added details yet.'}</p>}
      </div>
      <Icon name="chevronRight" size={18} className="person-card-arrow" />
    </Link>
  )
}

function DetailList({ icon, label, values, tone }: { icon: 'heart' | 'gift' | 'book' | 'bookOpen' | 'star' | 'x'; label: string; values: string[]; tone?: 'peach' | 'lilac' | 'warn' }) {
  if (values.length === 0) return null
  return (
    <div className="detail-row">
      <h3><Icon name={icon} size={16} /> {label}</h3>
      <ul className="chip-list">{values.map((value) => <li className={`chip${tone ? ` chip-${tone}` : ''}`} key={value}>{value}</li>)}</ul>
    </div>
  )
}

export function MemberDetailPage({ services, club, currentUid }: PageProps) {
  const { memberUid } = useParams()
  const members = useClubMembers(services, club.clubId)
  const [budget, setBudget] = useState('')
  if (members === null) return <p role="status" className="field-help">Loading profile…</p>
  const member = members.find((candidate) => candidate.uid === memberUid)
  if (!member) {
    return <div className="page-stack"><p className="auth-error" role="alert">This member is no longer in the club.</p><Link className="text-link back-link" to="/members"><Icon name="arrowLeft" size={14} /> All members</Link></div>
  }
  const isSelf = member.uid === currentUid
  const birthday = formatBirthday(member.birthdayMonth, member.birthdayDay)
  const daysAway = member.birthdayMonth && member.birthdayDay ? daysUntilBirthday(member.birthdayMonth, member.birthdayDay) : null
  const hasGiftDetails = Boolean(birthday) || member.favoriteTreats.length + member.favoriteDrinks.length + member.favoriteStores.length + member.wishlist.length + member.giftAvoid.length > 0
  const hasReading = member.favoriteAuthors.length + member.favoriteBooks.length + member.genres.length > 0
  const firstName = member.displayName.split(' ')[0]

  return (
    <div className="page-stack narrow-page wide-narrow">
      <Link className="text-link back-link" to="/members"><Icon name="arrowLeft" size={14} /> All members</Link>
      <header className="profile-hero">
        <Avatar name={member.displayName} photoURL={member.photoURL} size="xlarge" />
        <div>
          <h1>{member.displayName}</h1>
          <p className="person-meta">
            {roleLabels[member.role]}
            {member.sharedLocationLabel && <> · <Icon name="mapPin" size={14} /> {member.sharedLocationLabel}</>}
          </p>
          {member.about && <p className="profile-about">{member.about}</p>}
          {isSelf && <Link className="button button-outline" to="/profile"><Icon name="edit" size={16} /> Edit my profile</Link>}
        </div>
      </header>

      <section className="list-card gift-card">
        <div className="list-card-heading"><h2><Icon name="gift" size={20} /> Gift ideas</h2></div>
        {hasGiftDetails ? (
          <>
            {birthday && (
              <p className="birthday-line"><Icon name="cake" size={18} /> <strong>Birthday:</strong> {birthday}
                {daysAway !== null && daysAway <= 45 && <span className="chip chip-peach">{daysAway === 0 ? 'Today!' : daysAway === 1 ? 'Tomorrow' : `In ${daysAway} days`}</span>}
              </p>
            )}
            <DetailList icon="heart" label="Favorite treats" values={member.favoriteTreats} tone="peach" />
            <DetailList icon="heart" label="Favorite drinks" values={member.favoriteDrinks} tone="peach" />
            <DetailList icon="gift" label="Favorite shops" values={member.favoriteStores} />
            <DetailList icon="star" label="Wish list" values={member.wishlist} tone="lilac" />
            <DetailList icon="x" label="Please avoid" values={member.giftAvoid} tone="warn" />
          </>
        ) : (
          <p className="field-help">{isSelf ? 'You haven’t added any gift ideas yet. A few hints make life much easier for your friends!' : `${firstName} hasn’t added gift ideas yet.`}</p>
        )}
        {!isSelf && (
          <div className="gift-ai">
            <label htmlFor="gift-budget">Budget <span className="optional-label">OPTIONAL</span></label>
            <input id="gift-budget" className="inline-input" value={budget} maxLength={40} onChange={(event) => setBudget(event.target.value)} placeholder="e.g. under $25" />
            <AiAssist
              services={services}
              clubId={club.clubId}
              label={`Suggest gifts for ${firstName}`}
              againLabel="Suggest different gifts"
              description="Uses the interests on this page."
              request={() => ({ kind: 'giftIdeas', memberUid: member.uid, ...(budget.trim() ? { budget: budget.trim() } : {}) })}
              render={(result) => (
                <ul className="ai-gift-list">
                  {result.ideas.map((idea) => (
                    <li key={idea.title}><strong>{idea.title}</strong>{idea.priceRange && <span className="chip">{idea.priceRange}</span>}<p>{idea.why}</p></li>
                  ))}
                </ul>
              )}
            />
          </div>
        )}
      </section>

      {(hasReading || member.hobbies.length > 0) && (
        <section className="list-card">
          <div className="list-card-heading"><h2><Icon name="bookOpen" size={20} /> Reading and interests</h2></div>
          <DetailList icon="book" label="Favorite authors" values={member.favoriteAuthors} />
          <DetailList icon="book" label="Favorite books" values={member.favoriteBooks} />
          <DetailList icon="bookOpen" label="Favorite genres" values={member.genres} />
          <DetailList icon="heart" label="Hobbies and interests" values={member.hobbies} tone="lilac" />
        </section>
      )}
    </div>
  )
}
