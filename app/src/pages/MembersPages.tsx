import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { GiftPlans } from '../gifts/GiftPlans'
import { removePerson } from '../gifts/data'
import { callFunction, canManageClub, daysUntilBirthday, formatBirthday, friendlyError, useClubMembers, useClubPeople, type ClubMember } from '../lib/club'
import { buildInvitationUrl } from '../lib/invitations'
import { profileCompleteness } from '../lib/members'
import { AiAssist } from '../ui/AiAssist'
import { Avatar } from '../ui/Avatar'
import { useConfirm } from '../ui/confirm'
import { Icon } from '../ui/Icon'
import { InviteLinkPanel } from '../ui/InviteLinkPanel'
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
  const joined = useClubMembers(services, club.clubId)
  const people = useClubPeople(services, club.clubId)
  const canManage = canManageClub(club)
  const members = joined && people ? [...joined, ...people].sort((left, right) => left.displayName.localeCompare(right.displayName)) : null
  // Someone may join with the ordinary club link although an organizer already made a page for them.
  const doubles = canManage && joined && people ? people.flatMap((person) => {
    const match = joined.find((member) => member.displayName.trim().toLowerCase() === person.displayName.trim().toLowerCase())
    return match ? [person] : []
  }) : []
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
        <div className="button-row">
          {canManage && <Link className="button button-outline" to="/members/new"><Icon name="plus" size={16} /> Add someone</Link>}
          <Link className="button button-outline" to="/profile"><Icon name="edit" size={16} /> Edit my profile</Link>
        </div>
      </div>
      {doubles.map((person) => (
        <Link className="nudge-card" key={person.uid} to={`/members/${person.uid}`}>
          <Icon name="users" size={22} />
          <span><strong>{person.displayName} has joined</strong><small>Combine the page you made with their own, so their gift plans stay a surprise.</small></span>
          <Icon name="chevronRight" size={18} />
        </Link>
      ))}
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
          {member.managed && <span className="member-role">No account</span>}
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

/** What organizers can do with a page they keep for someone without an account. */
function ManagedPersonActions({ services, club, person, members }: PageProps & { person: ClubMember; members: ClubMember[] }) {
  const navigate = useNavigate()
  const confirm = useConfirm()
  const sameName = members.find((member) => member.displayName.trim().toLowerCase() === person.displayName.trim().toLowerCase())
  const [link, setLink] = useState('')
  const [memberUid, setMemberUid] = useState(sameName?.uid ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const firstName = person.displayName.split(' ')[0]

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true)
    setError(null)
    try { await action() } catch (cause) { setError(friendlyError(cause, fallback)) } finally { setBusy(false) }
  }
  const invite = () => run(async () => {
    const result = await callFunction<Record<string, unknown>, { token: string }>(services, 'createClubInvitation', { clubId: club.clubId, maxUses: 1, personId: person.uid })
    setLink(buildInvitationUrl(window.location.origin, result.token))
  }, 'We couldn’t make an invitation. Please try again.')
  async function combine() {
    const member = members.find((candidate) => candidate.uid === memberUid)
    if (!member) return
    if (!(await confirm({ title: `Combine with ${member.displayName}’s profile?`, message: `Anything ${member.displayName} hasn’t filled in is copied from this page, gift plans move over, and this page goes away. This can’t be undone.`, confirmLabel: 'Combine' }))) return
    await run(async () => {
      await callFunction(services, 'mergePerson', { clubId: club.clubId, personId: person.uid, memberUid: member.uid })
      navigate(`/members/${member.uid}`, { replace: true })
    }, 'We couldn’t combine these. Please try again.')
  }
  async function remove() {
    if (!(await confirm({ title: `Remove ${person.displayName}?`, message: 'Their page and the gift plans on it will be deleted for everyone.', confirmLabel: 'Remove', danger: true }))) return
    await run(async () => {
      await removePerson(services, club.clubId, person.uid)
      navigate('/members', { replace: true })
    }, 'We couldn’t remove this page. Please try again.')
  }

  return (
    <section className="list-card">
      <div className="list-card-heading"><h2><Icon name="settings" size={20} /> For organizers</h2></div>
      <p className="settings-description">{firstName} doesn’t have an account, so an organizer keeps this page.</p>
      <div className="button-row">
        <Link className="button button-soft" to={`/members/${person.uid}/edit`}><Icon name="edit" size={16} /> Edit this page</Link>
        <button className="button button-soft" type="button" disabled={busy} onClick={() => void invite()}><Icon name="mail" size={16} /> Invite {firstName}</button>
        <button className="text-button" type="button" disabled={busy} onClick={() => void remove()}><Icon name="trash" size={14} /> Remove</button>
      </div>
      {link && <InviteLinkPanel key={link} label={`An invitation just for ${firstName}. They take over this page when they join.`} url={link} shareTitle={`Join ${club.clubName} on LitSync`} shareText={`You’re invited to join ${club.clubName}, our book club’s private space on LitSync.`} />}
      {members.length > 1 && (
        <div className="ownership-transfer-form">
          <label htmlFor="combine-member">{sameName ? `${sameName.displayName} has joined. Combine the two?` : `Has ${firstName} already joined?`}</label>
          <div className="ownership-transfer-controls">
            <select id="combine-member" value={memberUid} onChange={(event) => setMemberUid(event.target.value)}>
              <option value="">Choose a member</option>
              {members.map((member) => <option key={member.uid} value={member.uid}>{member.displayName}</option>)}
            </select>
            <button className="button button-soft" type="button" disabled={busy || !memberUid} onClick={() => void combine()}>Combine</button>
          </div>
        </div>
      )}
      {error && <p className="auth-error" role="alert">{error}</p>}
    </section>
  )
}

export function MemberDetailPage({ services, club, currentUid }: PageProps) {
  const { memberUid } = useParams()
  const members = useClubMembers(services, club.clubId)
  const people = useClubPeople(services, club.clubId)
  const [budget, setBudget] = useState('')
  if (members === null || people === null) return <p role="status" className="field-help">Loading profile…</p>
  const member = [...members, ...people].find((candidate) => candidate.uid === memberUid)
  if (!member) {
    return <div className="page-stack"><p className="auth-error" role="alert">This member is no longer in the club.</p><Link className="text-link back-link" to="/members"><Icon name="arrowLeft" size={14} /> All members</Link></div>
  }
  const isSelf = member.uid === currentUid
  const birthday = formatBirthday(member.birthdayMonth, member.birthdayDay)
  const daysAway = member.birthdayMonth && member.birthdayDay ? daysUntilBirthday(member.birthdayMonth, member.birthdayDay) : null
  const hasGiftDetails = Boolean(birthday) || member.favoriteTreats.length + member.favoriteDrinks.length + member.favoriteStores.length + member.giftAvoid.length + (isSelf ? member.wishlist.length : 0) > 0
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
            {member.managed ? 'Not on LitSync' : roleLabels[member.role]}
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
            {isSelf && <DetailList icon="star" label="Wish list" values={member.wishlist} tone="lilac" />}
            <DetailList icon="x" label="Please avoid" values={member.giftAvoid} tone="warn" />
          </>
        ) : (
          <p className="field-help">{isSelf ? 'You haven’t added any gift ideas yet. A few hints make life much easier for your friends!' : member.wishlist.length > 0 ? 'Their wish list is under “Gift plans” below.' : member.managed ? 'Nothing here yet.' : `${firstName} hasn’t added gift ideas yet.`}</p>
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
              description="Uses what’s on this page, without the name."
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

      {isSelf
        ? <p className="privacy-note gp-private"><Icon name="gift" size={16} /> Friends can quietly plan gifts for you on this page. You’ll never see that part.</p>
        : <GiftPlans key={`plans-${member.uid}`} services={services} club={club} currentUid={currentUid} person={member} members={members} />}

      {(hasReading || member.hobbies.length > 0) && (
        <section className="list-card">
          <div className="list-card-heading"><h2><Icon name="bookOpen" size={20} /> Reading and interests</h2></div>
          <DetailList icon="book" label="Favorite authors" values={member.favoriteAuthors} />
          <DetailList icon="book" label="Favorite books" values={member.favoriteBooks} />
          <DetailList icon="bookOpen" label="Favorite genres" values={member.genres} />
          <DetailList icon="heart" label="Hobbies and interests" values={member.hobbies} tone="lilac" />
        </section>
      )}
      {member.managed && canManageClub(club) && <ManagedPersonActions key={`organizer-${member.uid}`} services={services} club={club} currentUid={currentUid} person={member} members={members} />}
    </div>
  )
}
