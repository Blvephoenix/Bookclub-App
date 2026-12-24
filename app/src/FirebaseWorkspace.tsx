import { Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useAuthSession } from './lib/auth/useAuthSession'
import type { AuthSession, ReadyAuthSession } from './lib/auth/useAuthSession'
import { useOwnName, type ClubContext } from './lib/club'
import { rememberPendingInvite, readInviteFromLocation, takePendingInvite } from './lib/invitations'
import { lazyPage } from './lib/lazyPage'
import { AccountPage, CreateClubForm, GoodbyePage, JoinClubForm } from './pages/AccountPages'
import { ClubHomePage } from './pages/HomePage'
import { MemberDetailPage, MemberDirectoryPage } from './pages/MembersPages'
import { Avatar } from './ui/Avatar'
import { LegalConsent, LegalPage, legalDocumentAt } from './pages/LegalPages'
import { MarketingPage } from './pages/MarketingPage'
import { ConfirmProvider } from './ui/confirm'
import { ErrorBoundary } from './ui/ErrorBoundary'
import { Icon, type IconName } from './ui/Icon'
import './App.css'
import './ui/ui.css'
import './shell.css'

// Route-level splitting keeps the first load small; each section loads when opened.
const EventsPage = lazyPage(() => import('./EventsWorkspace').then((module) => ({ default: module.EventsPage })))
const EventDetailPage = lazyPage(() => import('./EventsWorkspace').then((module) => ({ default: module.EventDetailPage })))
const EventEditorPage = lazyPage(() => import('./EventsWorkspace').then((module) => ({ default: module.EventEditorPage })))
const NextEventRsvp = lazyPage(() => import('./events/NextEventRsvp').then((module) => ({ default: module.NextEventRsvp })))
const DatePollNudge = lazyPage(() => import('./events/DatePolls').then((module) => ({ default: module.DatePollNudge })))
const BooksPage = lazyPage(() => import('./BooksWorkspace').then((module) => ({ default: module.BooksPage })))
const BookDetailPage = lazyPage(() => import('./BooksWorkspace').then((module) => ({ default: module.BookDetailPage })))
const CurrentReadPage = lazyPage(() => import('./BooksWorkspace').then((module) => ({ default: module.CurrentReadPage })))
const BookEditorPage = lazyPage(() => import('./BooksWorkspace').then((module) => ({ default: module.BookEditorPage })))
const ReadingEntryEditorPage = lazyPage(() => import('./BooksWorkspace').then((module) => ({ default: module.ReadingEntryEditorPage })))
const RecommendationsPage = lazyPage(() => import('./BooksWorkspace').then((module) => ({ default: module.RecommendationsPage })))
const RecommendationEditorPage = lazyPage(() => import('./BooksWorkspace').then((module) => ({ default: module.RecommendationEditorPage })))
const MemberProfilePage = lazyPage(() => import('./pages/ProfilePage').then((module) => ({ default: module.MemberProfilePage })))
const PersonEditorPage = lazyPage(() => import('./pages/PersonEditorPage').then((module) => ({ default: module.PersonEditorPage })))
const ClubSettingsPage = lazyPage(() => import('./pages/SettingsPage').then((module) => ({ default: module.ClubSettingsPage })))
const GiftExchangePage = lazyPage(() => import('./pages/ExchangePage').then((module) => ({ default: module.GiftExchangePage })))
const YearInReviewPage = lazyPage(() => import('./pages/YearInReviewPage').then((module) => ({ default: module.YearInReviewPage })))

type SignedInUser = NonNullable<ReadyAuthSession['user']>

type NavItem = { to: string; label: string; icon: IconName }

const mainNav: NavItem[] = [
  { to: '/home', label: 'Home', icon: 'home' },
  { to: '/events', label: 'Gatherings', icon: 'calendar' },
  { to: '/books', label: 'Books', icon: 'book' },
  { to: '/recommendations', label: 'Book ideas', icon: 'lightbulb' },
  { to: '/members', label: 'Members', icon: 'users' },
]
const extraNav: NavItem[] = [
  { to: '/gift-exchange', label: 'Gift exchange', icon: 'gift' },
  { to: '/year', label: 'Year in review', icon: 'chart' },
  { to: '/settings', label: 'Club settings', icon: 'settings' },
]
// The phone tab bar holds the four busiest sections; everything else is under "More".
const tabNav: NavItem[] = [mainNav[0], mainNav[1], mainNav[2], mainNav[4]]

export default function FirebaseWorkspace() {
  const session = useAuthSession()
  return <FirebaseSessionGate session={session} />
}

export function FirebaseSessionGate({ session }: { session: AuthSession }) {
  const location = useLocation()
  // Visitors who are not signed in see the marketing page at the site's front door.
  const atFrontDoor = location.pathname === '/' && !readInviteFromLocation(location)
  const legalDocument = legalDocumentAt(location.pathname)
  if (legalDocument) return <LegalPage document={legalDocument} />
  if (session.mode === 'loading') return atFrontDoor ? <MarketingPage /> : <FullPageMessage title="Opening your reading room…" />
  if (session.mode === 'preview') return <FullPageMessage title="Opening preview…" />
  if (session.mode === 'error') return <FullPageMessage title="LitSync isn’t set up yet" detail={session.message} />
  if (session.emailLinkState === 'working') return <FullPageMessage title="Signing you in…" />
  if (session.emailLinkState === 'needs-email') return <ConfirmEmailPage session={session} />
  const user = session.user
  if (!user) return location.pathname === '/goodbye' ? <GoodbyePage /> : atFrontDoor ? <MarketingPage /> : <SignInPage session={session} />
  return <ConfirmProvider><SignedInWorkspace session={session} user={user} /></ConfirmProvider>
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
      <span className="brand-mark" aria-hidden="true">L</span>
      <span className="brand-name">Lit<span>Sync</span></span>
    </div>
  )
}

function SignInPage({ session }: { session: ReadyAuthSession }) {
  const routerLocation = useLocation()
  const invite = useState(() => readInviteFromLocation(routerLocation) || readInviteFromLocation())[0]
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)

  // An emailed sign-in link opens a brand-new page, so keep the invitation for afterwards.
  useEffect(() => rememberPendingInvite(invite), [invite])

  async function sendLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSending(true)
    const ok = await session.sendEmailLink(email, invite)
    setSending(false)
    if (ok) setSentTo(email.trim())
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <Brand />
        <p className="eyebrow">A HOME FOR YOUR BOOK CLUB</p>
        <h1>{invite ? 'Your club saved you a seat.' : 'Good stories are better together.'}</h1>
        <p className="auth-description">
          {invite ? 'Sign in to accept your invitation.' : 'Keep your club’s books, gatherings, and gift ideas in one private place.'}
        </p>
        {sentTo ? (
          <div className="auth-sent" role="status">
            <Icon name="mail" size={28} />
            <h2>Check your email</h2>
            <p>We sent a sign-in link to <strong>{sentTo}</strong>. Open it on this device and you’ll be signed in — no password needed.</p>
            <button className="text-link link-button" type="button" onClick={() => setSentTo(null)}>Use a different email</button>
          </div>
        ) : (
          <>
            <button className="button button-primary auth-google-button" type="button" onClick={() => void session.signInWithGoogle()}>
              <span className="google-mark" aria-hidden="true">G</span> Continue with Google
            </button>
            <p className="auth-divider"><span>or</span></p>
            <form className="auth-email-form" onSubmit={(event) => void sendLink(event)}>
              <label htmlFor="auth-email">Sign in with your email</label>
              <input id="auth-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
              <button className="button button-outline" type="submit" disabled={sending}><Icon name="mail" size={16} /> {sending ? 'Sending…' : 'Email me a sign-in link'}</button>
              <p className="field-help">No password to remember — we email you a link to tap.</p>
            </form>
          </>
        )}
        {session.actionError && <p className="auth-error" role="alert">{session.actionError}</p>}
        <p className="auth-privacy"><Icon name="lock" size={14} /> Each club is private. Only its members can see what’s inside.</p>
        <LegalConsent />
        {import.meta.env.DEV && <p className="auth-dev-note">Local test mode: sign-in uses the Firebase emulator, not real accounts.</p>}
        {!invite && <p className="auth-back"><Link className="text-link" to="/"><Icon name="arrowLeft" size={14} /> About LitSync</Link></p>}
      </div>
    </main>
  )
}

function ConfirmEmailPage({ session }: { session: ReadyAuthSession }) {
  const [email, setEmail] = useState('')
  return (
    <main className="auth-page">
      <div className="auth-card">
        <Brand />
        <h1>Almost there.</h1>
        <p className="auth-description">To finish signing in, please confirm the email address the link was sent to.</p>
        <form className="auth-email-form" onSubmit={(event) => { event.preventDefault(); void session.completeEmailLink(email) }}>
          <label htmlFor="auth-confirm-email">Your email</label>
          <input id="auth-confirm-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          <button className="button button-primary" type="submit">Finish signing in</button>
        </form>
        {session.actionError && <p className="auth-error" role="alert">{session.actionError}</p>}
      </div>
    </main>
  )
}

function SignedInWorkspace({ session, user }: { session: ReadyAuthSession; user: SignedInUser }) {
  const { services } = session
  const navigate = useNavigate()
  const [memberships, setMemberships] = useState<ClubContext[] | null>(null)
  const [membershipError, setMembershipError] = useState(false)
  const storageKey = `bookclub.active.${user.uid}`
  const [activeClubId, setActiveClubId] = useState(() => {
    try { return localStorage.getItem(storageKey) ?? '' } catch { return '' }
  })

  // If they signed in to accept an invitation, take them straight to it.
  useEffect(() => {
    const pending = takePendingInvite()
    if (pending && !readInviteFromLocation()) navigate(`/join#invite=${encodeURIComponent(pending)}`, { replace: true })
  }, [navigate])

  useEffect(() => {
    const membershipsQuery = query(collection(services.firestore, 'users', user.uid, 'clubMemberships'), where('status', '==', 'active'))
    return onSnapshot(membershipsQuery, (snapshot) => {
      const current = snapshot.docs.map((entry) => {
        const data = entry.data()
        return {
          clubId: entry.id,
          clubName: typeof data.clubNameForSwitcher === 'string' ? data.clubNameForSwitcher : 'Book club',
          role: (data.role === 'owner' || data.role === 'admin' ? data.role : 'member') as ClubContext['role'],
        }
      }).sort((left, right) => left.clubName.localeCompare(right.clubName))
      setMemberships(current)
      setMembershipError(false)
    }, () => {
      setMembershipError(true)
      setMemberships([])
    })
  }, [services.firestore, user.uid])

  const selectClub = (clubId: string) => {
    setActiveClubId(clubId)
    try { localStorage.setItem(storageKey, clubId) } catch { /* optional preference */ }
  }

  // Links in emails name their club, so they open the right one for people in several clubs.
  const location = useLocation()
  const linkedClubId = new URLSearchParams(location.search).get('club')
  const linkedClub = linkedClubId ? memberships?.find((membership) => membership.clubId === linkedClubId) : undefined
  const activeClub = useMemo(
    () => linkedClub ?? memberships?.find((membership) => membership.clubId === activeClubId) ?? memberships?.[0] ?? null,
    [activeClubId, linkedClub, memberships],
  )
  useEffect(() => {
    if (!linkedClubId || memberships === null) return
    if (linkedClub) selectClub(linkedClub.clubId)
    const rest = new URLSearchParams(location.search)
    rest.delete('club')
    navigate({ pathname: location.pathname, search: rest.toString(), hash: location.hash }, { replace: true, state: location.state })
  }, [linkedClubId, memberships]) // eslint-disable-line react-hooks/exhaustive-deps -- only when a link is opened

  if (membershipError) return <FullPageMessage title="We couldn’t load your clubs" detail="Check your internet connection, then refresh this page." />
  if (memberships === null) return <FullPageMessage title="Finding your clubs…" />
  if (!activeClub) return <NewAccountRoutes session={session} user={user} onSelectClub={selectClub} />

  return <AuthenticatedShell session={session} user={user} memberships={memberships} activeClub={activeClub} onSelectClub={selectClub} />
}

function NewAccountRoutes({ session, user, onSelectClub }: { session: ReadyAuthSession; user: SignedInUser; onSelectClub: (clubId: string) => void }) {
  return (
    <main className="auth-page onboarding-page">
      <Routes>
        <Route path="/create-club" element={<CreateClubForm session={session} onCreated={onSelectClub} />} />
        <Route path="/join" element={<JoinClubForm session={session} onJoined={onSelectClub} />} />
        <Route path="/account" element={<AccountPage session={session} uid={user.uid} />} />
        <Route path="*" element={<WelcomePage session={session} user={user} />} />
      </Routes>
    </main>
  )
}

function WelcomePage({ session, user }: { session: ReadyAuthSession; user: SignedInUser }) {
  const firstName = user.displayName?.split(' ')[0]
  return (
    <section className="auth-card onboarding-card">
      <Brand />
      <p className="eyebrow">{firstName ? `WELCOME, ${firstName.toUpperCase()}` : 'WELCOME'}</p>
      <h1>Your next chapter starts with a club.</h1>
      <p className="auth-description">Were you invited? Open the link your organizer sent you. Or start a club of your own.</p>
      <div className="onboarding-actions">
        <Link className="button button-primary" to="/create-club"><Icon name="plus" size={16} /> Create a club</Link>
        <Link className="button button-outline" to="/join"><Icon name="mail" size={16} /> Join with an invitation</Link>
      </div>
      <Link className="text-link back-link" to="/account">Account settings</Link>
      <button className="auth-signout" type="button" onClick={() => void session.signOut()}>Sign out</button>
    </section>
  )
}

function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!open) return
    function onPointer(event: PointerEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) close()
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [close, open])
  return ref
}

function ClubSwitcher({ id, memberships, activeClub, onSelectClub }: { id: string; memberships: ClubContext[]; activeClub: ClubContext; onSelectClub: (clubId: string) => void }) {
  if (memberships.length < 2) return null
  return (
    <div className="club-switcher">
      <label htmlFor={id}>Your clubs</label>
      <select id={id} value={activeClub.clubId} onChange={(event) => onSelectClub(event.target.value)}>
        {memberships.map((membership) => <option key={membership.clubId} value={membership.clubId}>{membership.clubName}</option>)}
      </select>
    </div>
  )
}

function AuthenticatedShell({ session, user, memberships, activeClub, onSelectClub }: {
  session: ReadyAuthSession
  user: SignedInUser
  memberships: ClubContext[]
  activeClub: ClubContext
  onSelectClub: (clubId: string) => void
}) {
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const closeMenu = useMemo(() => () => setMenuOpen(false), [])
  const menuRef = useDismiss(menuOpen, closeMenu)
  // The name on their club profile is the one they can edit, so it wins over the sign-in account's name.
  const clubName = useOwnName(session.services, activeClub.clubId, user.uid)
  const displayName = clubName || user.displayName || user.email || 'Reader'
  const firstName = (clubName || user.displayName)?.split(' ')[0] || 'reader'
  const page = { services: session.services, club: activeClub, currentUid: user.uid }

  // Close menus and move to the top whenever the page changes.
  useEffect(() => {
    setMenuOpen(false)
    setMoreOpen(false)
    window.scrollTo(0, 0)
  }, [location.pathname])

  const moreActive = !tabNav.some((item) => location.pathname.startsWith(item.to))

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      {import.meta.env.DEV && (
        <div className="preview-banner connected-banner" role="status">
          <span className="preview-dot" aria-hidden="true" />
          <strong>Local test mode</strong>
          <span>Nothing here is saved to the real app.</span>
        </div>
      )}
      <div className="workspace">
        <aside className="sidebar" aria-label="Club navigation">
          <Link className="brand-link" to="/home" aria-label="LitSync home"><Brand /></Link>
          <ClubSwitcher id="club-select-desktop" memberships={memberships} activeClub={activeClub} onSelectClub={onSelectClub} />
          <nav className="primary-nav" aria-label="Main">
            {mainNav.map((item) => <SideLink key={item.to} item={item} />)}
            <p className="nav-heading">MORE</p>
            {extraNav.map((item) => <SideLink key={item.to} item={item} />)}
          </nav>
          <div className="sidebar-footer"><Icon name="lock" size={14} /> <span>Private to your club</span></div>
        </aside>

        <div className="main-column">
          <header className="topbar">
            <Link className="topbar-brand" to="/home" aria-label="LitSync home"><span className="brand-mark" aria-hidden="true">L</span></Link>
            <div className="topbar-club"><strong>{activeClub.clubName}</strong></div>
            <div className="account-menu" ref={menuRef}>
              <button className="account-button" type="button" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
                <Avatar name={displayName} photoURL={user.photoURL ?? undefined} size="small" />
                <span className="account-name">{displayName}</span>
                <Icon name="chevronDown" size={14} />
                <span className="visually-hidden">Account menu</span>
              </button>
              {menuOpen && (
                <div className="account-dropdown" role="menu">
                  <Link role="menuitem" to="/profile"><Icon name="user" size={16} /> My profile</Link>
                  <Link role="menuitem" to="/account"><Icon name="settings" size={16} /> Account</Link>
                  <Link role="menuitem" to="/create-club"><Icon name="plus" size={16} /> Start another club</Link>
                  <button role="menuitem" type="button" onClick={() => void session.signOut()}><Icon name="logout" size={16} /> Sign out</button>
                </div>
              )}
            </div>
          </header>

          <main id="main-content" className="main-content" tabIndex={-1}>
            <ErrorBoundary resetKey={location.pathname}>
            <Suspense fallback={<p role="status" className="field-help">Loading…</p>}>
              <Routes>
                <Route path="/" element={<Navigate to="/home" replace />} />
                <Route path="/finish-sign-in" element={<Navigate to="/home" replace />} />
                <Route path="/sign-in" element={<Navigate to="/home" replace />} />
                <Route path="/home" element={<ClubHomePage {...page} firstName={firstName} rsvp={(eventId) => <Suspense fallback={null}><NextEventRsvp {...page} eventId={eventId} /></Suspense>} dateNudge={<Suspense fallback={null}><DatePollNudge {...page} /></Suspense>} />} />
                <Route path="/events/new" element={<EventEditorPage {...page} />} />
                <Route path="/events/:eventId/edit" element={<EventEditorPage {...page} />} />
                <Route path="/events/:eventId" element={<EventDetailPage {...page} />} />
                <Route path="/events" element={<EventsPage {...page} />} />
                <Route path="/members/new" element={<PersonEditorPage {...page} />} />
                <Route path="/members/:personId/edit" element={<PersonEditorPage {...page} />} />
                <Route path="/members/:memberUid" element={<MemberDetailPage {...page} />} />
                <Route path="/members" element={<MemberDirectoryPage {...page} />} />
                <Route path="/profile" element={<MemberProfilePage {...page} />} />
                <Route path="/books/current" element={<CurrentReadPage {...page} />} />
                <Route path="/books/:bookId/edit" element={<BookEditorPage {...page} />} />
                <Route path="/books/:bookId" element={<BookDetailPage {...page} />} />
                <Route path="/books" element={<BooksPage {...page} />} />
                <Route path="/reading-history/new" element={<ReadingEntryEditorPage {...page} />} />
                <Route path="/reading-history/:entryId/edit" element={<ReadingEntryEditorPage {...page} />} />
                <Route path="/recommendations/new" element={<RecommendationEditorPage {...page} />} />
                <Route path="/recommendations/:recommendationId/edit" element={<RecommendationEditorPage {...page} />} />
                <Route path="/recommendations" element={<RecommendationsPage {...page} />} />
                <Route path="/gift-exchange" element={<GiftExchangePage {...page} />} />
                <Route path="/year" element={<YearInReviewPage {...page} />} />
                <Route path="/settings" element={<ClubSettingsPage {...page} />} />
                <Route path="/account" element={<AccountPage session={session} uid={user.uid} />} />
                <Route path="/create-club" element={<CreateClubForm session={session} onCreated={onSelectClub} />} />
                <Route path="/join" element={<JoinClubForm session={session} onJoined={onSelectClub} />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
            </ErrorBoundary>
          </main>
        </div>
      </div>

      <nav className="tab-bar" aria-label="Main (phone)">
        {tabNav.map((item) => (
          <NavLink key={item.to} to={item.to} className={({ isActive }) => `tab-link${isActive ? ' is-active' : ''}`}>
            <Icon name={item.icon} size={22} /><span>{item.label}</span>
          </NavLink>
        ))}
        <button className={`tab-link${moreActive || moreOpen ? ' is-active' : ''}`} type="button" aria-haspopup="dialog" aria-expanded={moreOpen} onClick={() => setMoreOpen(true)}>
          <Icon name="more" size={22} /><span>More</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="more-sheet-backdrop" onClick={() => setMoreOpen(false)}>
          <div className="more-sheet" role="dialog" aria-modal="true" aria-label="More" onClick={(event) => event.stopPropagation()}>
            <div className="more-sheet-header">
              <strong>{activeClub.clubName}</strong>
              <button className="icon-button" type="button" aria-label="Close" autoFocus onClick={() => setMoreOpen(false)}><Icon name="x" size={20} /></button>
            </div>
            <ClubSwitcher id="club-select-phone" memberships={memberships} activeClub={activeClub} onSelectClub={onSelectClub} />
            <div className="more-sheet-links">
              {[mainNav[3], ...extraNav].map((item) => <Link key={item.to} to={item.to}><Icon name={item.icon} size={20} /> {item.label}</Link>)}
              <Link to="/profile"><Icon name="user" size={20} /> My profile</Link>
              <Link to="/account"><Icon name="lock" size={20} /> Account</Link>
              <button type="button" onClick={() => void session.signOut()}><Icon name="logout" size={20} /> Sign out</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SideLink({ item }: { item: NavItem }) {
  return (
    <NavLink to={item.to} className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}>
      <span className="nav-icon"><Icon name={item.icon} size={19} /></span><span>{item.label}</span>
    </NavLink>
  )
}

function NotFound() {
  return (
    <div className="page-stack">
      <section className="list-card empty-state-card">
        <div className="empty-illustration" aria-hidden="true"><Icon name="search" size={26} /></div>
        <h2>We couldn’t find that page.</h2>
        <p>It may have been moved or removed.</p>
        <Link className="button button-primary" to="/home">Back to home</Link>
      </section>
    </div>
  )
}
