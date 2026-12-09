import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent } from 'react'
import { collection, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { Link, NavLink, Navigate, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuthSession } from './lib/auth/useAuthSession'
import type { AuthSession } from './lib/auth/useAuthSession'
import type { FirebaseServices } from './lib/firebase/client'
import { formatEventDatePart } from './lib/events'
import { buildInvitationUrl, extractInviteToken } from './lib/invitations'
import { formatProfileList, parseProfileList, PROFILE_LIST_LIMITS } from './lib/members'
import './App.css'

// Route-level splitting keeps the initial signed-in shell smaller; the event and
// book workspaces only load when a member opens those sections.
const EventsPage = lazy(() => import('./EventsWorkspace').then((module) => ({ default: module.EventsPage })))
const EventDetailPage = lazy(() => import('./EventsWorkspace').then((module) => ({ default: module.EventDetailPage })))
const EventEditorPage = lazy(() => import('./EventsWorkspace').then((module) => ({ default: module.EventEditorPage })))
const BooksPage = lazy(() => import('./BooksWorkspace').then((module) => ({ default: module.BooksPage })))
const BookEditorPage = lazy(() => import('./BooksWorkspace').then((module) => ({ default: module.BookEditorPage })))
const ReadingEntryEditorPage = lazy(() => import('./BooksWorkspace').then((module) => ({ default: module.ReadingEntryEditorPage })))
const RecommendationsPage = lazy(() => import('./BooksWorkspace').then((module) => ({ default: module.RecommendationsPage })))
const RecommendationEditorPage = lazy(() => import('./BooksWorkspace').then((module) => ({ default: module.RecommendationEditorPage })))

type ClubMembership = {
  clubId: string
  clubName: string
  role: 'owner' | 'admin' | 'member'
  status: 'active'
}

type Invitation = {
  id: string
  createdAt?: { toDate: () => Date }
  expiresAt?: { toDate: () => Date }
  maxUses: number
  useCount: number
  revokedAt: unknown
}

const clubNavigation = [
  { to: '/home', label: 'Home', icon: '⌂' },
  { to: '/events', label: 'Events', icon: '◷' },
  { to: '/members', label: 'Members', icon: '♧' },
  { to: '/profile', label: 'My profile', icon: '☺' },
  { to: '/books', label: 'Books we’ve read', icon: '▤' },
  { to: '/recommendations', label: 'Book ideas', icon: '✳' },
  { to: '/settings', label: 'Club settings', icon: '⚙' },
  { to: '/account', label: 'Account', icon: '◉' },
]

export default function FirebaseWorkspace() {
  const session = useAuthSession()
  return <FirebaseSessionGate session={session} />
}

export function FirebaseSessionGate({ session }: { session: AuthSession }) {
  if (session.mode === 'loading') return <FullPageMessage title="Opening your reading room…" />
  if (session.mode === 'preview') return <FullPageMessage title="Opening preview…" />
  if (session.mode === 'error') {
    return <FullPageMessage title="Firebase setup needs attention" detail={session.message} />
  }
  const user = session.user
  if (!user) return <SignInPage session={session} />
  return <SignedInWorkspace session={session} user={user} />
}

function FullPageMessage({ title, detail }: { title: string; detail?: string }) {
  return (
    <main className="auth-page">
      <div className="auth-card" role="status">
        <Brand />
        <h1>{title}</h1>
        {detail && <p className="auth-description">{detail}</p>}
      </div>
    </main>
  )
}

function Brand() {
  return (
    <div className="auth-brand">
      <span className="brand-mark" aria-hidden="true">b</span>
      <span className="brand-name">Book Club<span>Companion</span></span>
    </div>
  )
}

function SignInPage({ session }: { session: Extract<AuthSession, { mode: 'ready' }> }) {
  const [searchParams] = useSearchParams()
  const isInvited = Boolean(searchParams.get('invite') || new URLSearchParams(window.location.hash.slice(1)).get('invite'))
  return (
    <main className="auth-page">
      <div className="auth-card">
        <Brand />
        <p className="eyebrow">A HOME FOR YOUR BOOK CLUB</p>
        <h1>{isInvited ? 'Your club saved you a seat.' : 'Good stories are better together.'}</h1>
        <p className="auth-description">
          {isInvited
            ? 'Sign in with Google to securely accept your private invitation.'
            : 'Create a private club, or join one with an invitation from its owner.'}
        </p>
        <button className="button button-primary auth-google-button" type="button" onClick={() => void session.signInWithGoogle()}>
          <GoogleMark /> Continue with Google
        </button>
        {session.actionError && <p className="auth-error" role="alert">{session.actionError}</p>}
        <p className="auth-privacy">Your account is used to sign in. Club information is private to each club’s active members.</p>
        {import.meta.env.DEV && <p className="auth-dev-note">Local mode uses the Firebase Auth emulator and a synthetic identity; production Google OAuth credentials are not used.</p>}
      </div>
    </main>
  )
}

function GoogleMark() {
  return <span className="google-mark" aria-hidden="true">G</span>
}

function SignedInWorkspace({ session, user }: { session: Extract<AuthSession, { mode: 'ready' }>; user: NonNullable<Extract<AuthSession, { mode: 'ready' }>['user']> }) {
  const { services } = session
  const [memberships, setMemberships] = useState<ClubMembership[] | null>(null)
  const [membershipError, setMembershipError] = useState<string | null>(null)
  const [activeClubId, setActiveClubId] = useState(() => {
    try { return localStorage.getItem(`bookclub.active.${user.uid}`) ?? '' } catch { return '' }
  })

  useEffect(() => {
    let cancelled = false
    const membershipsQuery = query(
      collection(services.firestore, 'users', user.uid, 'clubMemberships'),
      where('status', '==', 'active'),
    )
    const unsubscribe = onSnapshot(membershipsQuery, (snapshot) => {
      if (cancelled) return
      const current = snapshot.docs.map((entry) => {
        const data = entry.data()
        return {
          clubId: entry.id,
          clubName: typeof data.clubNameForSwitcher === 'string' ? data.clubNameForSwitcher : 'Book club',
          role: data.role as ClubMembership['role'],
          status: 'active' as const,
        }
      })
      setMemberships(current)
      setMembershipError(null)
      setActiveClubId((currentId) => current.some((membership) => membership.clubId === currentId)
        ? currentId
        : current[0]?.clubId ?? '')
    }, (error) => {
      if (cancelled) return
      setMembershipError(error.message)
      setMemberships([])
    })

    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [services.firestore, user.uid])

  useEffect(() => {
    try {
      if (activeClubId) localStorage.setItem(`bookclub.active.${user.uid}`, activeClubId)
      else localStorage.removeItem(`bookclub.active.${user.uid}`)
    } catch {
      // The app still works if this browser blocks local storage.
    }
  }, [activeClubId, user.uid])

  const activeClub = useMemo(
    () => memberships?.find((membership) => membership.clubId === activeClubId) ?? null,
    [activeClubId, memberships],
  )

  function selectClub(clubId: string) {
    setActiveClubId(clubId)
    try { localStorage.setItem(`bookclub.active.${user.uid}`, clubId) } catch { /* optional preference */ }
  }

  if (membershipError) return <FullPageMessage title="Could not load your clubs" detail="Check the local emulator, then refresh this page." />
  if (memberships === null) return <FullPageMessage title="Finding your clubs…" />
  if (memberships.length === 0) {
    return <NewAccountRoutes session={session} user={user} />
  }

  return (
    <AuthenticatedShell
      session={session}
      user={user}
      memberships={memberships}
      activeClub={activeClub ?? memberships[0]}
      onSelectClub={selectClub}
    />
  )
}

function WelcomePage({ session, user }: { session: Extract<AuthSession, { mode: 'ready' }>; user: NonNullable<Extract<AuthSession, { mode: 'ready' }>['user']> }) {
  const [searchParams] = useSearchParams()
  const inviteToken = searchParams.get('invite')
  const joinPath = inviteToken ? `/join?invite=${encodeURIComponent(inviteToken)}` : '/join'
  const displayName = user.displayName?.split(' ')[0] || 'reader'
  return (
    <main className="auth-page">
      <section className="auth-card onboarding-card">
        <Brand />
        <p className="eyebrow">WELCOME, {displayName.toUpperCase()}</p>
        <h1>Your next chapter starts with a club.</h1>
        <p className="auth-description">Create a private book club of your own, or join someone else’s with their invitation link.</p>
        <div className="onboarding-actions">
          <Link className="button button-primary" to="/create-club">＋ Create a club</Link>
          <Link className="button button-outline" to={joinPath}>Join with an invitation</Link>
        </div>
        <Link className="text-link back-link" to="/account">Manage account and archived clubs</Link>
        <button className="auth-signout" type="button" onClick={() => void session.signOut()}>Sign out</button>
      </section>
    </main>
  )
}

function NewAccountRoutes({ session, user }: { session: Extract<AuthSession, { mode: 'ready' }>; user: NonNullable<Extract<AuthSession, { mode: 'ready' }>['user']> }) {
  const selectClub = () => undefined
  return (
    <Routes>
      <Route path="/create-club" element={<CreateClubForm services={session.services} onCreated={selectClub} />} />
      <Route path="/join" element={<JoinClubForm services={session.services} onJoined={selectClub} />} />
      <Route path="/account" element={<AccountManagementPage session={session} uid={user.uid} />} />
      <Route path="*" element={<WelcomePage session={session} user={user} />} />
    </Routes>
  )
}

function AuthenticatedShell({
  session,
  user,
  memberships,
  activeClub,
  onSelectClub,
}: {
  session: Extract<AuthSession, { mode: 'ready' }>
  user: NonNullable<Extract<AuthSession, { mode: 'ready' }>['user']>
  memberships: ClubMembership[]
  activeClub: ClubMembership
  onSelectClub: (clubId: string) => void
}) {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <div className="preview-banner connected-banner" role="status">
        <span className="preview-dot" aria-hidden="true" />
        <strong>{import.meta.env.DEV ? 'Local emulator' : 'Private club space'}</strong>
        <span>{import.meta.env.DEV ? 'Synthetic test account data only.' : 'Only active club members can view this club.'}</span>
      </div>
      <div className="workspace">
        <aside className="sidebar" aria-label="Club navigation">
          <Brand />
          <div className="club-picker">
            <label htmlFor="firebase-club-select">Your clubs</label>
            <select id="firebase-club-select" value={activeClub.clubId} onChange={(event) => onSelectClub(event.target.value)}>
              {memberships.map((membership) => (
                <option key={membership.clubId} value={membership.clubId}>{membership.clubName}</option>
              ))}
            </select>
            <div className="club-actions">
              <Link to="/create-club"><span aria-hidden="true">＋</span> Create a club</Link>
              <Link to="/join"><span aria-hidden="true">↗</span> Join with an invite</Link>
            </div>
          </div>
          <p className="nav-heading">YOUR CLUB</p>
          <nav className="primary-nav" aria-label="Main navigation">
            {clubNavigation.map((item) => (
              <NavLink key={item.to} to={item.to} className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}>
                <span className="nav-icon" aria-hidden="true">{item.icon}</span><span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="sidebar-note"><span className="note-sparkle" aria-hidden="true">✳</span><p>Your club, your stories, your people.</p></div>
          <div className="sidebar-footer">⌑ <span>Private to club members</span></div>
        </aside>

        <div className="main-column">
          <header className="topbar">
            <div className="breadcrumb"><span>Your clubs</span><span className="breadcrumb-divider" aria-hidden="true">/</span><strong>{activeClub.clubName}</strong></div>
            <div className="account-chip">
              <span className="avatar avatar-small" aria-hidden="true">{(user.displayName || 'R').charAt(0).toUpperCase()}</span>
              <span>{user.displayName || user.email || 'Reader'}</span>
              <button className="auth-signout auth-signout-small" type="button" onClick={() => void session.signOut()}>Sign out</button>
            </div>
          </header>
          <main id="main-content" className="main-content" tabIndex={-1}>
            <Suspense fallback={<p role="status" className="field-help">Loading this section…</p>}>
              <Routes>
              <Route path="/" element={<Navigate to="/home" replace />} />
              <Route path="/home" element={<ClubHomePage services={session.services} club={activeClub} />} />
              <Route path="/events/new" element={<EventEditorPage services={session.services} club={activeClub} currentUid={user.uid} />} />
              <Route path="/events/:eventId/edit" element={<EventEditorPage services={session.services} club={activeClub} currentUid={user.uid} />} />
              <Route path="/events/:eventId" element={<EventDetailPage services={session.services} club={activeClub} />} />
              <Route path="/events" element={<EventsPage services={session.services} club={activeClub} />} />
              <Route path="/members" element={<MemberDirectoryPage services={session.services} club={activeClub} currentUid={user.uid} />} />
              <Route path="/profile" element={<MemberProfilePage services={session.services} club={activeClub} uid={user.uid} />} />
              <Route path="/books/:bookId/edit" element={<BookEditorPage services={session.services} club={activeClub} currentUid={user.uid} />} />
              <Route path="/books" element={<BooksPage services={session.services} club={activeClub} currentUid={user.uid} />} />
              <Route path="/reading-history/new" element={<ReadingEntryEditorPage services={session.services} club={activeClub} currentUid={user.uid} />} />
              <Route path="/reading-history/:entryId/edit" element={<ReadingEntryEditorPage services={session.services} club={activeClub} currentUid={user.uid} />} />
              <Route path="/recommendations/new" element={<RecommendationEditorPage services={session.services} club={activeClub} currentUid={user.uid} />} />
              <Route path="/recommendations/:recommendationId/edit" element={<RecommendationEditorPage services={session.services} club={activeClub} currentUid={user.uid} />} />
              <Route path="/recommendations" element={<RecommendationsPage services={session.services} club={activeClub} currentUid={user.uid} />} />
              <Route path="/settings" element={<ClubSettingsPage services={session.services} club={activeClub} currentUid={user.uid} />} />
              <Route path="/account" element={<AccountManagementPage session={session} uid={user.uid} />} />
              <Route path="/create-club" element={<CreateClubForm services={session.services} onCreated={onSelectClub} />} />
              <Route path="/join" element={<JoinClubForm services={session.services} onJoined={onSelectClub} />} />
              <Route path="*" element={<ClubPlaceholderPage eyebrow="NOT FOUND" title="That page isn’t here" description="Choose a section from your club menu." />} />
              </Routes>
            </Suspense>
          </main>
        </div>
      </div>
    </div>
  )
}

type ClubMember = {
  uid: string
  displayName: string
  role: 'owner' | 'admin' | 'member'
  about: string
  favoriteAuthors: string[]
  favoriteBooks: string[]
  genres: string[]
  hobbies: string[]
  sharedLocationLabel?: string
}

function MemberDirectoryPage({ services, club, currentUid }: { services: FirebaseServices; club: ClubMembership; currentUid: string }) {
  const [members, setMembers] = useState<ClubMember[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  useEffect(() => {
    const membersQuery = query(
      collection(services.firestore, 'clubs', club.clubId, 'members'),
      where('status', '==', 'active'),
    )
    return onSnapshot(membersQuery, (snapshot) => {
      const records = snapshot.docs.map((entry) => {
        const data = entry.data()
        return {
          uid: entry.id,
          displayName: typeof data.displayName === 'string' ? data.displayName : 'Book club member',
          role: data.role === 'owner' || data.role === 'admin' ? data.role : 'member',
          about: typeof data.about === 'string' ? data.about : '',
          favoriteAuthors: Array.isArray(data.favoriteAuthors) ? data.favoriteAuthors.filter((item): item is string => typeof item === 'string') : [],
          favoriteBooks: Array.isArray(data.favoriteBooks) ? data.favoriteBooks.filter((item): item is string => typeof item === 'string') : [],
          genres: Array.isArray(data.genres) ? data.genres.filter((item): item is string => typeof item === 'string') : [],
          hobbies: Array.isArray(data.hobbies) ? data.hobbies.filter((item): item is string => typeof item === 'string') : [],
          sharedLocationLabel: typeof data.sharedLocationLabel === 'string' ? data.sharedLocationLabel : undefined,
        }
      })
      records.sort((left, right) => left.displayName.localeCompare(right.displayName))
      setMembers(records)
      setError(null)
    }, () => setError('Could not load member profiles for this club.'))
  }, [club.clubId, services.firestore])

  const normalizedSearch = search.trim().toLowerCase()
  const visibleMembers = (members ?? []).filter((member) => {
    if (!normalizedSearch) return true
    const searchable = [
      member.displayName,
      member.about,
      member.sharedLocationLabel ?? '',
      ...member.favoriteAuthors,
      ...member.favoriteBooks,
      ...member.genres,
      ...member.hobbies,
    ].join(' ').toLowerCase()
    return searchable.includes(normalizedSearch)
  })

  return (
    <div className="page-stack">
      <div className="page-header">
        <div><p className="eyebrow">THE PEOPLE BEHIND THE PAGES</p><h1>Your people</h1><p className="page-intro">Profiles are shared with active members of {club.clubName}. Every field is optional.</p></div>
        <Link className="button button-outline" to="/profile">Edit my profile</Link>
      </div>
      <label className="directory-search-label" htmlFor="member-search">Find a member or interest</label>
      <input id="member-search" className="directory-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search names, books, genres, or hobbies" />
      {error && <p className="auth-error" role="alert">{error}</p>}
      {members === null ? <p role="status" className="field-help">Loading member profiles…</p> : visibleMembers.length > 0 ? (
        <section className="member-grid" aria-label="Active club members">
          {visibleMembers.map((member) => <MemberCard key={member.uid} member={member} isSelf={member.uid === currentUid} />)}
        </section>
      ) : (
        <section className="list-card empty-state-card"><div className="empty-illustration" aria-hidden="true">♧</div><h2>{members.length === 0 ? 'You’re the first reader here.' : 'No matching profiles.'}</h2><p>{members.length === 0 ? 'Invite a few members to start building your club directory.' : 'Try a different name or interest.'}</p></section>
      )}
      <p className="privacy-note">General area only—never enter a home address. Blank profile fields stay blank.</p>
    </div>
  )
}

function MemberCard({ member, isSelf }: { member: ClubMember; isSelf: boolean }) {
  const details = [
    ['Favorite authors', member.favoriteAuthors],
    ['Favorite books', member.favoriteBooks],
    ['Genres', member.genres],
    ['Hobbies', member.hobbies],
  ] as const

  return (
    <article className="member-card">
      <div className="member-card-top">
        <span className="avatar avatar-large sage" aria-hidden="true">{member.displayName.charAt(0).toUpperCase()}</span>
        <span className={`member-role role-${member.role}`}>{member.role}</span>
      </div>
      <h2>{member.displayName}{isSelf && <span className="you-label"> YOU</span>}</h2>
      {member.about && <p className="member-about">{member.about}</p>}
      {member.sharedLocationLabel && <p className="member-area"><span aria-hidden="true">⌖</span> {member.sharedLocationLabel}</p>}
      <div className="member-profile-details">
        {details.filter(([, values]) => values.length > 0).map(([label, values]) => (
          <p key={label}><strong>{label}:</strong> {values.join(', ')}</p>
        ))}
      </div>
      <span className="member-private"><span aria-hidden="true">⌑</span> Shared with this club</span>
    </article>
  )
}

type ProfileFormValues = {
  displayName: string
  favoriteAuthors: string
  favoriteBooks: string
  genres: string
  hobbies: string
  about: string
  sharedLocationLabel: string
}

function MemberProfilePage({ services, club, uid }: { services: FirebaseServices; club: ClubMembership; uid: string }) {
  const profileRef = useMemo(() => doc(services.firestore, 'clubs', club.clubId, 'members', uid), [club.clubId, services.firestore, uid])
  const [values, setValues] = useState<ProfileFormValues>({
    displayName: '', favoriteAuthors: '', favoriteBooks: '', genres: '', hobbies: '', about: '', sharedLocationLabel: '',
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => onSnapshot(profileRef, (snapshot) => {
    if (!snapshot.exists()) {
      setError('Your club profile is not available. Refresh or contact a club admin.')
      setLoading(false)
      return
    }
    const data = snapshot.data()
    setValues({
      displayName: typeof data.displayName === 'string' ? data.displayName : '',
      favoriteAuthors: formatProfileList(data.favoriteAuthors),
      favoriteBooks: formatProfileList(data.favoriteBooks),
      genres: formatProfileList(data.genres),
      hobbies: formatProfileList(data.hobbies),
      about: typeof data.about === 'string' ? data.about : '',
      sharedLocationLabel: typeof data.sharedLocationLabel === 'string' ? data.sharedLocationLabel : '',
    })
    setError(null)
    setLoading(false)
  }, () => {
    setError('Could not load your profile. Check that you are an active member of this club.')
    setLoading(false)
  }), [profileRef])

  function updateValue(field: keyof ProfileFormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    setSaved(false)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setSaved(false)
    setError(null)
    try {
      const displayName = values.displayName.trim()
      const about = values.about.trim()
      const sharedLocationLabel = values.sharedLocationLabel.trim()
      if (displayName.length < 1 || displayName.length > 80) throw new Error('Display name must be between 1 and 80 characters.')
      if (about.length > 500) throw new Error('About me must be 500 characters or fewer.')
      if (sharedLocationLabel.length > 100) throw new Error('General area must be 100 characters or fewer.')

      await updateDoc(profileRef, {
        displayName,
        favoriteAuthors: parseProfileList(values.favoriteAuthors, PROFILE_LIST_LIMITS.favoriteAuthors),
        favoriteBooks: parseProfileList(values.favoriteBooks, PROFILE_LIST_LIMITS.favoriteBooks),
        genres: parseProfileList(values.genres, PROFILE_LIST_LIMITS.genres),
        hobbies: parseProfileList(values.hobbies, PROFILE_LIST_LIMITS.hobbies),
        about,
        sharedLocationLabel,
        profileUpdatedAt: serverTimestamp(),
      })
      setSaved(true)
    } catch (cause) {
      const hasFirebaseCode = typeof cause === 'object' && cause !== null && 'code' in cause
      setError(cause instanceof Error && !hasFirebaseCode
        ? cause.message
        : 'Could not save your profile. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page-stack narrow-page">
      <div className="page-header"><div><p className="eyebrow">YOUR DETAILS</p><h1>My profile</h1><p className="page-intro">Choose what you’d like active members of {club.clubName} to know. Every field except your display name is optional.</p></div></div>
      {loading ? <p role="status" className="field-help">Loading your profile…</p> : (
        <form className="form-card profile-form" onSubmit={(event) => void handleSubmit(event)}>
          <div className="profile-sharing-note"><strong>Shared with this club</strong><span>Your profile fields are visible to active members of {club.clubName}. Leave anything blank that you don’t want to share.</span></div>
          <label htmlFor="profile-display-name">Display name</label>
          <input id="profile-display-name" autoComplete="name" maxLength={80} required value={values.displayName} onChange={(event) => updateValue('displayName', event.target.value)} />
          <label htmlFor="profile-authors">Favorite authors <span className="optional-label">OPTIONAL</span></label>
          <textarea id="profile-authors" maxLength={1800} rows={2} value={values.favoriteAuthors} onChange={(event) => updateValue('favoriteAuthors', event.target.value)} placeholder="Separate names with commas or new lines" />
          <label htmlFor="profile-books">Favorite books <span className="optional-label">OPTIONAL</span></label>
          <textarea id="profile-books" maxLength={1800} rows={2} value={values.favoriteBooks} onChange={(event) => updateValue('favoriteBooks', event.target.value)} placeholder="A few books you love" />
          <label htmlFor="profile-genres">Genres <span className="optional-label">OPTIONAL</span></label>
          <input id="profile-genres" maxLength={1800} value={values.genres} onChange={(event) => updateValue('genres', event.target.value)} placeholder="Mystery, historical fiction…" />
          <label htmlFor="profile-hobbies">Hobbies and interests <span className="optional-label">OPTIONAL</span></label>
          <textarea id="profile-hobbies" maxLength={2700} rows={2} value={values.hobbies} onChange={(event) => updateValue('hobbies', event.target.value)} placeholder="Gardening, baking, hiking…" />
          <label htmlFor="profile-about">About me <span className="optional-label">OPTIONAL</span></label>
          <textarea id="profile-about" maxLength={500} rows={3} value={values.about} onChange={(event) => updateValue('about', event.target.value)} placeholder="A few words about you" />
          <label htmlFor="profile-location">General area <span className="optional-label">OPTIONAL</span></label>
          <input id="profile-location" maxLength={100} value={values.sharedLocationLabel} onChange={(event) => updateValue('sharedLocationLabel', event.target.value)} placeholder="City or broad meetup area" />
          <p className="field-help">Enter only a broad city or meetup area. Never enter a home address or precise location.</p>
          {error && <p role="alert" className="auth-error">{error}</p>}
          {saved && <p role="status" className="success-message">Your profile has been saved for this club.</p>}
          <button className="button button-primary" disabled={saving} type="submit">{saving ? 'Saving…' : 'Save profile'}</button>
        </form>
      )}
      <Link className="text-link back-link" to="/members">← Back to members</Link>
    </div>
  )
}

function ClubHomePage({ services, club }: { services: FirebaseServices; club: ClubMembership }) {
  const [nextEvent, setNextEvent] = useState<{ id: string; title: string; startsAt: { toDate: () => Date }; timezone: string; venueName: string; venueAddress?: string; status: string } | null>(null)
  const [eventsLoaded, setEventsLoaded] = useState(false)
  const canManage = club.role === 'owner' || club.role === 'admin'

  useEffect(() => {
    const eventsQuery = query(collection(services.firestore, 'clubs', club.clubId, 'events'), orderBy('startsAt', 'asc'))
    return onSnapshot(eventsQuery, (snapshot) => {
      const now = Date.now()
      const upcoming = snapshot.docs
        .map((entry) => ({ id: entry.id, ...entry.data() }) as { id: string; title: string; startsAt: { toDate: () => Date }; timezone: string; venueName: string; venueAddress?: string; status: string })
        .find((event) => event.status === 'scheduled' && event.startsAt.toDate().getTime() >= now)
      setNextEvent(upcoming ?? null)
      setEventsLoaded(true)
    }, () => setEventsLoaded(true))
  }, [club.clubId, services.firestore])

  return (
    <div className="page-stack">
      <div className="welcome-row">
        <div><p className="eyebrow">YOUR READING ROOM</p><h1>Welcome to <em>{club.clubName}.</em></h1><p className="page-intro">Your private club space is ready. Invite your readers, then make it yours.</p></div>
        <Link className="button button-primary" to="/settings">Invite a reader <span aria-hidden="true">→</span></Link>
      </div>
      <section className="authenticated-empty-grid" aria-label="Club sections">
        <article className="authenticated-empty-card"><span className="stat-icon sage" aria-hidden="true">◷</span><h2>Gatherings</h2><p>Plan where and when your club will meet.</p><Link className="text-link" to="/events">Open events →</Link></article>
        <article className="authenticated-empty-card"><span className="stat-icon peach" aria-hidden="true">▤</span><h2>Shared reading</h2><p>Keep the books you’ve read together in one list.</p><Link className="text-link" to="/books">Open books →</Link></article>
        <article className="authenticated-empty-card"><span className="stat-icon lilac" aria-hidden="true">✳</span><h2>Book ideas</h2><p>Collect suggestions for what to read next.</p><Link className="text-link" to="/recommendations">Open ideas →</Link></article>
      </section>
      <section className="next-event-card">
        <div><p className="eyebrow">COMING UP</p><h2>Next gathering</h2></div>
        {!eventsLoaded ? <p role="status" className="field-help">Looking for your next gathering…</p> : nextEvent ? (
          <div className="next-event-summary">
            <div><h3>{nextEvent.title}</h3><p>{formatEventDatePart(nextEvent.startsAt.toDate(), nextEvent.timezone, 'date')} · {formatEventDatePart(nextEvent.startsAt.toDate(), nextEvent.timezone, 'time')}</p><p>{nextEvent.venueName}{nextEvent.venueAddress ? ` · ${nextEvent.venueAddress}` : ''}</p></div>
            <Link className="button button-soft" to={`/events/${nextEvent.id}`}>See details</Link>
          </div>
        ) : (
          <div className="next-event-summary"><p className="field-help">No gathering is scheduled yet.</p>{canManage && <Link className="text-link" to="/events/new">Plan one →</Link>}</div>
        )}
      </section>
      <p className="demo-footnote">{import.meta.env.DEV ? 'This club is in the local emulator and is temporary test data.' : 'This club is private to its active members.'}</p>
    </div>
  )
}

function ClubPlaceholderPage({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <div className="page-stack">
      <div className="page-header"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="page-intro">{description}</p></div></div>
      <section className="list-card empty-state-card"><div className="empty-illustration" aria-hidden="true">✳</div><h2>Nothing here yet.</h2><p>This section is ready for your club’s content.</p></section>
    </div>
  )
}

function CreateClubForm({ services, onCreated }: { services: FirebaseServices; onCreated: (clubId: string) => void }) {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const createClub = httpsCallable<{ name: string; description: string; timezone: string }, { clubId: string }>(services.functions, 'createClub')
      const result = await createClub({ name: name.trim(), description: description.trim(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' })
      onCreated(result.data.clubId)
      navigate('/home')
    } catch (cause) {
      setError(callableError(cause, 'Could not create this club. Check the name and try again.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page-stack narrow-page">
      <div className="page-header"><div><p className="eyebrow">A NEW LITTLE CORNER</p><h1>Start a book club</h1><p className="page-intro">Your club will be private. You’ll be its owner and can invite readers next.</p></div></div>
      <form className="form-card" onSubmit={(event) => void handleSubmit(event)}>
        <label htmlFor="firebase-club-name">Club name</label>
        <input id="firebase-club-name" autoComplete="organization" maxLength={80} minLength={2} required value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. The Sunday Book Circle" />
        <label htmlFor="firebase-club-description">A little about your club <span className="optional-label">OPTIONAL</span></label>
        <textarea id="firebase-club-description" maxLength={300} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What kinds of books do you love?" />
        <p className="field-help">Club members will be able to see the name and description.</p>
        {error && <p role="alert" className="auth-error">{error}</p>}
        <button className="button button-primary" disabled={saving} type="submit">{saving ? 'Creating…' : 'Create private club'}</button>
      </form>
      <Link className="text-link back-link" to="/home">← Back to your club</Link>
    </div>
  )
}

function JoinClubForm({ services, onJoined }: { services: FirebaseServices; onJoined: (clubId: string) => void }) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [token, setToken] = useState(() => searchParams.get('invite') ?? new URLSearchParams(window.location.hash.slice(1)).get('invite') ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const inviteToken = extractInviteToken(token)
      const redeem = httpsCallable<{ token: string }, { clubId: string }>(services.functions, 'redeemClubInvitation')
      const result = await redeem({ token: inviteToken })
      onJoined(result.data.clubId)
      navigate('/home')
    } catch (cause) {
      setError(callableError(cause, 'This invitation could not be accepted. Ask the club owner for a current link.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page-stack narrow-page">
      <div className="page-header"><div><p className="eyebrow">A SEAT AT THE TABLE</p><h1>Join a club</h1><p className="page-intro">Paste the private invitation link or code shared by a club owner or admin.</p></div></div>
      <form className="form-card" onSubmit={(event) => void handleSubmit(event)}>
        <label htmlFor="firebase-invite-token">Invitation link or code</label>
        <input id="firebase-invite-token" autoComplete="off" required value={token} onChange={(event) => setToken(event.target.value)} placeholder="Paste your invitation here" />
        <p className="field-help">Invitations are private, expire after seven days, and can be used once by default.</p>
        {error && <p role="alert" className="auth-error">{error}</p>}
        <button className="button button-primary" disabled={saving} type="submit">{saving ? 'Joining…' : 'Join private club'}</button>
      </form>
      <Link className="text-link back-link" to="/home">← Back to your club</Link>
    </div>
  )
}

type ArchivedClubIndex = {
  clubId: string
  clubName: string
  archivedAt?: { toDate: () => Date }
}

function AccountManagementPage({ session, uid }: { session: Extract<AuthSession, { mode: 'ready' }>; uid: string }) {
  const [archivedClubs, setArchivedClubs] = useState<ArchivedClubIndex[] | null>(null)
  const [archiveError, setArchiveError] = useState<string | null>(null)
  const [accountError, setAccountError] = useState<string | null>(null)
  const [accountConfirmation, setAccountConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [needsReauthentication, setNeedsReauthentication] = useState(false)
  const [deleted, setDeleted] = useState(false)

  useEffect(() => onSnapshot(collection(session.services.firestore, 'users', uid, 'archivedClubs'), (snapshot) => {
    setArchivedClubs(snapshot.docs.map((entry) => {
      const data = entry.data()
      return {
        clubId: entry.id,
        clubName: typeof data.clubName === 'string' ? data.clubName : 'Archived book club',
        archivedAt: data.archivedAt && typeof data.archivedAt.toDate === 'function' ? data.archivedAt : undefined,
      }
    }))
    setArchiveError(null)
  }, () => setArchiveError('Could not load archived clubs for this account.')), [session.services.firestore, uid])

  async function permanentlyDeleteArchivedClub(club: ArchivedClubIndex, confirmationName: string) {
    setBusy(true)
    setArchiveError(null)
    try {
      const remove = httpsCallable<{ clubId: string; confirmationName: string }, { deleted: boolean }>(session.services.functions, 'deleteArchivedClub')
      await remove({ clubId: club.clubId, confirmationName })
    } catch (cause) {
      setArchiveError(callableError(cause, 'Could not delete this archived club.'))
    } finally {
      setBusy(false)
    }
  }

  async function deleteAccount() {
    if (accountConfirmation !== 'DELETE') return
    setBusy(true)
    setAccountError(null)
    setNeedsReauthentication(false)
    try {
      const remove = httpsCallable<Record<string, never>, { deleted: boolean }>(session.services.functions, 'deleteAccount')
      await remove({})
      setDeleted(true)
      await session.signOut()
    } catch (cause) {
      const message = callableError(cause, 'Could not delete the account. Resolve club ownership/archive requirements and try again.')
      setAccountError(message)
      setNeedsReauthentication(message.toLowerCase().includes('sign in again'))
    } finally {
      setBusy(false)
    }
  }

  if (deleted) return <FullPageMessage title="Your account was deleted" detail="Your sign-in and memberships were removed. Shared club records remain with anonymized attribution." />

  return (
    <div className="page-stack">
      <div className="page-header"><div><p className="eyebrow">ACCOUNT AND PRIVACY</p><h1>Account settings</h1><p className="page-intro">Manage archived clubs and your account-wide data.</p></div></div>

      <section className="list-card">
        <div className="list-card-heading"><h2>Archived clubs</h2><span className="sample-label">OWNER ONLY</span></div>
        <p className="settings-description">When a club’s last owner leaves, its shared records are archived. Permanent deletion is a separate, explicit action.</p>
        {archivedClubs && archivedClubs.length > 0 && <p role="status" className="info-message">Permanently delete the archived clubs below before account deletion can finish.</p>}
        {archiveError && <p role="alert" className="auth-error">{archiveError}</p>}
        {archivedClubs === null ? <p role="status" className="field-help">Loading archived clubs…</p> : archivedClubs.length === 0 ? (
          <p className="field-help">There are no archived clubs linked to this account.</p>
        ) : (
          <div className="archived-club-list">
            {archivedClubs.map((club) => <ArchivedClubItem key={club.clubId} club={club} busy={busy} onDelete={permanentlyDeleteArchivedClub} />)}
          </div>
        )}
      </section>

      <section className="list-card danger-card">
        <div className="list-card-heading"><h2>Delete account</h2><span className="danger-label">IRREVERSIBLE</span></div>
        <p className="settings-description">This removes your account and memberships across clubs. Shared club history is retained, with your attribution anonymized as “Former member.” If you own a club with other active members, transfer ownership first. Archived clubs must be permanently deleted separately before the account can be removed.</p>
        {accountError && <p role="alert" className="auth-error">{accountError}</p>}
        {needsReauthentication && <button className="button button-outline reauth-button" type="button" onClick={() => void session.reauthenticateWithGoogle()}>Reauthenticate with Google</button>}
        <label className="confirm-delete-label" htmlFor="delete-account-confirmation">Type DELETE to confirm</label>
        <input id="delete-account-confirmation" className="confirmation-input" value={accountConfirmation} onChange={(event) => setAccountConfirmation(event.target.value)} autoComplete="off" />
        <button className="button button-danger" type="button" disabled={busy || accountConfirmation !== 'DELETE'} onClick={() => void deleteAccount()}>{busy ? 'Deleting…' : 'Delete my account'}</button>
      </section>
    </div>
  )
}

function ArchivedClubItem({ club, busy, onDelete }: { club: ArchivedClubIndex; busy: boolean; onDelete: (club: ArchivedClubIndex, confirmationName: string) => Promise<void> }) {
  const [confirmation, setConfirmation] = useState('')
  return (
    <div className="archived-club-item">
      <div><h3>{club.clubName}</h3><p className="field-help">Archived {club.archivedAt?.toDate().toLocaleDateString() ?? 'recently'}</p></div>
      <label htmlFor={`confirm-archive-${club.clubId}`}>Type the club name to permanently delete its records</label>
      <input id={`confirm-archive-${club.clubId}`} className="confirmation-input" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" />
      <button className="button button-danger" type="button" disabled={busy || confirmation !== club.clubName} onClick={() => void onDelete(club, confirmation)}>Permanently delete club</button>
    </div>
  )
}

function ClubSettingsPage({ services, club, currentUid }: { services: FirebaseServices; club: ClubMembership; currentUid: string }) {
  const { firestore, functions } = services
  const [invitations, setInvitations] = useState<Invitation[] | null>(null)
  const [inviteUrl, setInviteUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [renderedAt] = useState(() => Date.now())
  const canInvite = club.role === 'owner' || club.role === 'admin'

  useEffect(() => {
    if (!canInvite) return
    return onSnapshot(collection(firestore, 'clubs', club.clubId, 'invitations'), (snapshot) => {
      setInvitations(snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }) as Invitation))
      setError(null)
    }, () => setError('Could not load invitations for this club.'))
  }, [canInvite, club.clubId, firestore])

  async function makeInvite() {
    setBusy(true)
    setError(null)
    try {
      const create = httpsCallable<{ clubId: string }, { invitationId: string; token: string; expiresAt: string }>(functions, 'createClubInvitation')
      const result = await create({ clubId: club.clubId })
      setInviteUrl(buildInvitationUrl(window.location.origin, result.data.token))
    } catch (cause) {
      setError(callableError(cause, 'Could not create an invitation.'))
    } finally {
      setBusy(false)
    }
  }

  async function revokeInvite(invitationId: string) {
    setBusy(true)
    setError(null)
    try {
      const revoke = httpsCallable<{ clubId: string; invitationId: string }, { revoked: boolean }>(functions, 'revokeClubInvitation')
      await revoke({ clubId: club.clubId, invitationId })
      if (inviteUrl) setInviteUrl(null)
    } catch (cause) {
      setError(callableError(cause, 'Could not revoke that invitation.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page-stack">
      <div className="page-header"><div><p className="eyebrow">MAKE IT YOURS</p><h1>Club settings</h1><p className="page-intro">Manage invitations for {club.clubName}. Membership and role changes are secured by the server.</p></div></div>
      <section className="list-card">
        <div className="list-card-heading"><h2>Invite readers</h2><span className="sample-label">{club.role.toUpperCase()}</span></div>
        {canInvite ? (
          <>
            <p className="settings-description">Create a one-use invitation. The link is shown only when created; the stored token is hashed.</p>
            <button className="button button-primary" type="button" onClick={() => void makeInvite()} disabled={busy}>{busy ? 'Working…' : '＋ Create invitation'}</button>
            {inviteUrl && <div className="invite-link-panel"><label htmlFor="new-invite-link">Copy this private link now</label><input id="new-invite-link" readOnly value={inviteUrl} onFocus={(event) => event.currentTarget.select()} /><p className="field-help">This link is secret. Share it only with the person you intend to invite.</p></div>}
            {invitations === null ? <p className="field-help">Loading invitations…</p> : (
              <ul className="invitation-list">
                {invitations.map((invitation) => {
                  const revoked = Boolean(invitation.revokedAt)
                  const expired = invitation.expiresAt ? invitation.expiresAt.toDate().getTime() <= renderedAt : false
                  const used = invitation.useCount >= invitation.maxUses
                  const active = !revoked && !expired && !used
                  return <li className="invitation-item" key={invitation.id}>
                    <span><strong>{active ? 'Active invitation' : revoked ? 'Revoked' : expired ? 'Expired' : 'Used'}</strong><small>{invitation.useCount} / {invitation.maxUses} uses</small></span>
                    {active && <button className="text-button" type="button" disabled={busy} onClick={() => void revokeInvite(invitation.id)}>Revoke</button>}
                  </li>
                })}
              </ul>
            )}
          </>
        ) : <p className="settings-description">Only a club owner or admin can create and revoke invitations.</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
      </section>
      <ClubMemberManagement services={services} club={club} currentUid={currentUid} />
    </div>
  )
}

function ClubMemberManagement({ services, club, currentUid }: { services: FirebaseServices; club: ClubMembership; currentUid: string }) {
  const navigate = useNavigate()
  const [members, setMembers] = useState<Array<{ uid: string; displayName: string; role: ClubMember['role'] }> | null>(null)
  const [selectedOwnerUid, setSelectedOwnerUid] = useState('')
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const isOwner = club.role === 'owner'

  useEffect(() => {
    const membersQuery = query(
      collection(services.firestore, 'clubs', club.clubId, 'members'),
      where('status', '==', 'active'),
    )
    return onSnapshot(membersQuery, (snapshot) => {
      const activeMembers = snapshot.docs.map((entry) => {
        const data = entry.data()
        return {
          uid: entry.id,
          displayName: typeof data.displayName === 'string' ? data.displayName : 'Book club member',
          role: data.role === 'owner' || data.role === 'admin' ? data.role : 'member',
        }
      }).sort((left, right) => left.displayName.localeCompare(right.displayName))
      setMembers(activeMembers)
      setSelectedOwnerUid((selected) => activeMembers.some((member) => member.uid === selected && member.uid !== currentUid)
        ? selected
        : activeMembers.find((member) => member.uid !== currentUid)?.uid ?? '')
      setError(null)
    }, () => setError('Could not load the active member list.'))
  }, [club.clubId, currentUid, services.firestore])

  async function removeMember(member: { uid: string; displayName: string; role: ClubMember['role'] }) {
    if (!window.confirm(`Remove ${member.displayName} from ${club.clubName}? Their shared club records will remain with their attribution anonymized.`)) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const remove = httpsCallable<{ clubId: string; memberUid: string }, { removed: boolean }>(services.functions, 'removeClubMember')
      await remove({ clubId: club.clubId, memberUid: member.uid })
      setNotice(`${member.displayName} was removed. Shared club records were retained with anonymized attribution.`)
    } catch (cause) {
      setError(callableError(cause, 'Could not remove this member.'))
    } finally {
      setBusy(false)
    }
  }

  async function transferOwnership(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const newOwner = members?.find((member) => member.uid === selectedOwnerUid)
    if (!newOwner || !window.confirm(`Transfer ownership of ${club.clubName} to ${newOwner.displayName}? You will become an admin.`)) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const transfer = httpsCallable<{ clubId: string; newOwnerUid: string }, { transferred: boolean }>(services.functions, 'transferClubOwnership')
      await transfer({ clubId: club.clubId, newOwnerUid: newOwner.uid })
      setNotice(`Ownership transferred to ${newOwner.displayName}. You are now an admin and may leave if you wish.`)
    } catch (cause) {
      setError(callableError(cause, 'Could not transfer club ownership.'))
    } finally {
      setBusy(false)
    }
  }

  async function leaveClub() {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const leave = httpsCallable<{ clubId: string }, { left: boolean; archived: boolean }>(services.functions, 'leaveClub')
      const result = await leave({ clubId: club.clubId })
      navigate(result.data.archived ? '/account' : '/home')
    } catch (cause) {
      setError(callableError(cause, 'Could not leave this club. If you own the club, transfer ownership first.'))
    } finally {
      setBusy(false)
      setConfirmLeave(false)
    }
  }

  const removableMembers = (members ?? []).filter((member) => {
    if (member.uid === currentUid || member.role === 'owner') return false
    return isOwner || (club.role === 'admin' && member.role === 'member')
  })

  return (
    <section className="list-card">
      <div className="list-card-heading"><h2>Members and ownership</h2><span className="sample-label">{members?.length ?? '…'} ACTIVE</span></div>
      <p className="settings-description">Membership and roles are managed securely per club. Removed members immediately lose access.</p>
      {members === null ? <p className="field-help">Loading active members…</p> : (
        <ul className="club-member-list">
          {members.map((member) => (
            <li key={member.uid} className="club-member-row">
              <span className="avatar avatar-small" aria-hidden="true">{member.displayName.charAt(0).toUpperCase()}</span>
              <span className="club-member-name">{member.displayName}{member.uid === currentUid && <small>YOU</small>}</span>
              <span className={`member-role role-${member.role}`}>{member.role}</span>
              {removableMembers.some((candidate) => candidate.uid === member.uid) && (
                <button className="text-button" type="button" disabled={busy} onClick={() => void removeMember(member)}>Remove</button>
              )}
            </li>
          ))}
        </ul>
      )}

      {isOwner && (members?.some((member) => member.uid !== currentUid) ?? false) && (
        <form className="ownership-transfer-form" onSubmit={(event) => void transferOwnership(event)}>
          <label htmlFor="new-club-owner">Transfer ownership</label>
          <div className="ownership-transfer-controls">
            <select id="new-club-owner" value={selectedOwnerUid} onChange={(event) => setSelectedOwnerUid(event.target.value)} required>
              <option value="" disabled>Choose an active member</option>
              {(members ?? []).filter((member) => member.uid !== currentUid).map((member) => (
                <option value={member.uid} key={member.uid}>{member.displayName} ({member.role})</option>
              ))}
            </select>
            <button className="button button-soft" type="submit" disabled={busy || !selectedOwnerUid}>Transfer</button>
          </div>
          <p className="field-help">You will become an admin. Transfer before leaving while other members remain.</p>
        </form>
      )}

      <div className="leave-club-section">
        {!confirmLeave ? (
          <>
            <button className="text-button" type="button" disabled={busy || (isOwner && (members?.length ?? 0) > 1)} onClick={() => setConfirmLeave(true)}>Leave this club</button>
            {isOwner && (members?.length ?? 0) > 1 && <p className="field-help">Transfer ownership to an active member before leaving.</p>}
          </>
        ) : (
          <div className="leave-confirm-panel">
            <p>{isOwner && members?.length === 1
              ? 'Leaving will archive this club. You can permanently delete it separately from account settings.'
              : 'Your profile and access will be removed; shared records will remain with attribution anonymized. Owners must transfer ownership first.'}</p>
            <button className="button button-soft" type="button" disabled={busy} onClick={() => void leaveClub()}>{busy ? 'Leaving…' : 'Confirm leave'}</button>
            <button className="text-button" type="button" disabled={busy} onClick={() => setConfirmLeave(false)}>Cancel</button>
          </div>
        )}
      </div>
      {notice && <p role="status" className="success-message">{notice}</p>}
      {error && <p role="alert" className="auth-error">{error}</p>}
    </section>
  )
}

function callableError(error: unknown, fallback: string): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = String(error.code)
    const message = 'message' in error && typeof error.message === 'string' ? error.message.toLowerCase() : ''
    if (code.includes('already-exists')) return 'You already belong to that club.'
    if (code.includes('not-found')) return 'That invitation is invalid or no longer active.'
    if (code.includes('failed-precondition')) {
      if (message.includes('transfer ownership')) return 'Transfer ownership to an active member before leaving or deleting your account.'
      if (message.includes('archived clubs')) return 'Permanently delete your archived clubs before deleting your account.'
      if (message.includes('confirmation name')) return 'The confirmation name does not match this club.'
      if (message.includes('expired') || message.includes('revoked')) return 'That invitation expired or was revoked.'
      if (message.includes('recent')) return 'Sign in again before deleting your account.'
      return 'This action cannot be completed in the club’s current state.'
    }
    if (code.includes('permission-denied')) return 'You do not have permission to do that.'
    if (code.includes('resource-exhausted')) return 'This action has reached its limit. Try again later.'
  }
  return fallback
}
