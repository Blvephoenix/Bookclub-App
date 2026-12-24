import { Suspense, useState, type FormEvent, type ReactNode } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { shouldUsePreviewMode } from './lib/auth/mode'
import { lazyPage } from './lib/lazyPage'
import './App.css'

const FirebaseWorkspace = lazyPage(() => import('./FirebaseWorkspace'))

type DemoClub = {
  id: string
  name: string
}

const initialClubs: DemoClub[] = [
  { id: 'test-club', name: 'Test Book Club' },
  { id: 'second-test-club', name: 'Second Test Club' },
]

const navigation = [
  { to: '/home', label: 'Home', icon: '⌂' },
  { to: '/events', label: 'Events', icon: '◷' },
  { to: '/members', label: 'Members', icon: '♧' },
  { to: '/books', label: 'Books we’ve read', icon: '▤' },
  { to: '/recommendations', label: 'Book ideas', icon: '✳' },
  { to: '/settings', label: 'Club settings', icon: '⚙' },
]

function App() {
  const previewMode = shouldUsePreviewMode(import.meta.env.DEV, import.meta.env.VITE_FIREBASE_USE_EMULATORS)
  if (previewMode) return <PreviewApp />
  return <Suspense fallback={<main className="auth-page"><p role="status">Loading sign-in…</p></main>}><FirebaseWorkspace /></Suspense>
}

export function PreviewApp() {
  const [clubs, setClubs] = useState(initialClubs)
  const [activeClubId, setActiveClubId] = useState(initialClubs[0].id)
  const activeClub = clubs.find((club) => club.id === activeClubId) ?? clubs[0]

  function createDemoClub(name: string) {
    const club = { id: `preview-${Date.now()}`, name }
    setClubs((current) => [...current, club])
    setActiveClubId(club.id)
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <div className="preview-banner" role="status">
        <span className="preview-dot" aria-hidden="true" />
        <strong>Preview mode</strong>
        <span>Sample clubs and content only — nothing is saved yet.</span>
      </div>

      <div className="workspace">
        <aside className="sidebar" aria-label="Club navigation">
          <Link className="brand" to="/home" aria-label="LitSync home">
            <span className="brand-mark" aria-hidden="true">L</span>
            <span className="brand-name">Lit<span>Sync</span></span>
          </Link>

          <div className="club-picker">
            <label htmlFor="club-select">Your clubs</label>
            <select
              id="club-select"
              value={activeClub.id}
              onChange={(event) => setActiveClubId(event.target.value)}
            >
              {clubs.map((club) => (
                <option key={club.id} value={club.id}>{club.name}</option>
              ))}
            </select>
            <div className="club-actions">
              <Link to="/create-club"><span aria-hidden="true">＋</span> Create a club</Link>
              <Link to="/join"><span aria-hidden="true">↗</span> Join with an invite</Link>
            </div>
          </div>

          <p className="nav-heading">YOUR CLUB</p>
          <nav className="primary-nav" aria-label="Main navigation">
            {navigation.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}
              >
                <span className="nav-icon" aria-hidden="true">{item.icon}</span>
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="sidebar-note">
            <span className="note-sparkle" aria-hidden="true">✳</span>
            <p>A little space for all the stories you share.</p>
          </div>
          <div className="sidebar-footer">
            <span className="privacy-lock" aria-hidden="true">⌑</span>
            Private club space
          </div>
        </aside>

        <div className="main-column">
          <header className="topbar">
            <div className="mobile-brand" aria-hidden="true">
              <span className="brand-mark">L</span>
              <span>LitSync</span>
            </div>
            <div className="breadcrumb">
              <span>Preview workspace</span>
              <span className="breadcrumb-divider" aria-hidden="true">/</span>
              <strong>{activeClub.name}</strong>
            </div>
            <div className="account-chip" aria-label="Preview account, not signed in">
              <span className="avatar avatar-small" aria-hidden="true">P</span>
              <span>Preview</span>
            </div>
          </header>

          <main id="main-content" className="main-content" tabIndex={-1}>
            <Routes>
              <Route path="/" element={<Navigate to="/home" replace />} />
              <Route path="/home" element={<HomePage clubName={activeClub.name} />} />
              <Route path="/events" element={<EventsPage clubName={activeClub.name} />} />
              <Route path="/members" element={<MembersPage clubName={activeClub.name} />} />
              <Route path="/books" element={<BooksPage clubName={activeClub.name} />} />
              <Route path="/recommendations" element={<RecommendationsPage clubName={activeClub.name} />} />
              <Route path="/settings" element={<SettingsPage clubName={activeClub.name} />} />
              <Route path="/create-club" element={<CreateClubPage onCreate={createDemoClub} />} />
              <Route path="/join" element={<JoinClubPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </main>
        </div>
      </div>
    </div>
  )
}

function Eyebrow({ children }: { children: string }) {
  return <p className="eyebrow">{children}</p>
}

function HomePage({ clubName }: { clubName: string }) {
  return (
    <div className="page-stack">
      <section className="welcome-row">
        <div>
          <Eyebrow>YOUR READING ROOM</Eyebrow>
          <h1>Good stories are better <em>together.</em></h1>
          <p className="page-intro">A shared home for {clubName} — the people, places, and pages that bring you together.</p>
        </div>
        <Link className="button button-primary" to="/events"><span aria-hidden="true">＋</span> Explore your club</Link>
      </section>

      <section className="stats-grid" aria-label="Sample club highlights">
        <article className="stat-card">
          <span className="stat-icon sage" aria-hidden="true">▤</span>
          <div><p className="stat-label">Books read together</p><p className="stat-value">12 <span>sample</span></p></div>
          <span className="stat-decoration" aria-hidden="true">↗</span>
        </article>
        <article className="stat-card">
          <span className="stat-icon peach" aria-hidden="true">♧</span>
          <div><p className="stat-label">Lovely readers</p><p className="stat-value">6 <span>sample</span></p></div>
          <span className="stat-decoration" aria-hidden="true">↗</span>
        </article>
        <article className="stat-card">
          <span className="stat-icon lilac" aria-hidden="true">◷</span>
          <div><p className="stat-label">Next gathering</p><p className="stat-value stat-date">Jan 16 <span>sample</span></p></div>
          <span className="stat-decoration" aria-hidden="true">↗</span>
        </article>
      </section>

      <section className="home-grid">
        <article className="feature-card reading-card">
          <div className="section-heading">
            <div><Eyebrow>ON THE BOOKSHELF</Eyebrow><h2>Our latest read</h2></div>
            <Link className="text-link" to="/books">See reading history <span aria-hidden="true">→</span></Link>
          </div>
          <div className="book-feature">
            <div className="book-cover" aria-label="Decorative sample book cover">
              <span className="cover-topline">A SAMPLE TITLE</span>
              <span className="cover-art" aria-hidden="true"><i /><i /><i /></span>
              <span className="cover-title">The<br />Garden<br />Between</span>
              <span className="cover-author">SAMPLE AUTHOR</span>
            </div>
            <div className="book-copy">
              <span className="status-pill status-read">FINISHED TOGETHER</span>
              <h3> The Garden Between </h3>
              <p className="muted">Sample Author · Sample metadata</p>
              <p className="book-note">“A gentle reminder that every good story leaves us with something to talk about.”</p>
              <Link className="text-link" to="/books">Open book details <span aria-hidden="true">→</span></Link>
            </div>
          </div>
        </article>

        <article className="feature-card event-card">
          <div className="section-heading">
            <div><Eyebrow>COMING UP</Eyebrow><h2>Let’s get together</h2></div>
            <Link className="round-link" to="/events" aria-label="View all events">→</Link>
          </div>
          <div className="event-date"><span>JAN</span><strong>16</strong><span>SATURDAY</span></div>
          <div className="event-details">
            <h3>Stories & something warm</h3>
            <p><span aria-hidden="true">◷</span> 3:00 PM <span className="event-dot">·</span> Sample event</p>
            <p><span aria-hidden="true">⌖</span> Sample location — preview only</p>
          </div>
          <Link className="button button-soft" to="/events">See event details</Link>
        </article>
      </section>

      <section className="recommendation-strip">
        <div className="strip-icon" aria-hidden="true">✳</div>
        <div className="strip-copy"><Eyebrow>UP NEXT, MAYBE?</Eyebrow><h2>Good books start with a good suggestion.</h2><p>Keep all your club’s “we should read this” ideas in one place.</p></div>
        <Link className="button button-outline" to="/recommendations">Browse book ideas <span aria-hidden="true">→</span></Link>
      </section>
      <p className="demo-footnote">Everything on this page is sample preview content. It is not connected to an account or saved anywhere.</p>
    </div>
  )
}

function PageHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="page-header">
      <div><Eyebrow>{eyebrow}</Eyebrow><h1>{title}</h1><p className="page-intro">{description}</p></div>
      {action}
    </div>
  )
}

function EventsPage({ clubName }: { clubName: string }) {
  return (
    <div className="page-stack">
      <PageHeader eyebrow="MAKE A DATE" title="Gatherings" description={`Plans and places for ${clubName}. Event management will connect to your private club after Firebase setup.`} action={<button className="button button-primary" type="button" disabled title="Available when the event feature is connected">＋ Plan a gathering</button>} />
      <section className="list-card">
        <div className="list-card-heading"><h2>Upcoming</h2><span className="sample-label">SAMPLE EVENT</span></div>
        <div className="event-list-item"><div className="calendar-tile"><span>JAN</span><strong>16</strong></div><div className="list-item-copy"><h3>Stories & something warm</h3><p>Saturday, January 16 · 3:00 PM</p><p className="muted">Sample location — preview only</p></div><span className="event-kind">Book discussion</span></div>
        <div className="empty-hint"><span aria-hidden="true">✳</span> Your club’s real events will live here once connected.</div>
      </section>
    </div>
  )
}

function MembersPage({ clubName }: { clubName: string }) {
  return (
    <div className="page-stack">
      <PageHeader eyebrow="THE PEOPLE BEHIND THE PAGES" title="Your people" description={`A private directory for ${clubName}. Member profiles will be visible only to active members of their club.`} />
      <section className="member-grid" aria-label="Synthetic sample members">
        {[
          { name: 'Demo member 01', initial: 'D', color: 'sage', detail: 'Loves mysteries · Weekend gardener' },
          { name: 'Demo member 02', initial: 'D', color: 'peach', detail: 'Loves historical fiction · Makes pottery' },
          { name: 'Demo member 03', initial: 'D', color: 'lilac', detail: 'Loves fantasy · Amateur baker' },
        ].map((member) => (
          <article className="member-card" key={member.name}>
            <span className={`avatar avatar-large ${member.color}`} aria-hidden="true">{member.initial}</span>
            <span className="sample-label">SYNTHETIC PROFILE</span>
            <h2>{member.name}</h2>
            <p>{member.detail}</p>
            <span className="member-private"><span aria-hidden="true">⌑</span> Club members only</span>
          </article>
        ))}
      </section>
    </div>
  )
}

function BooksPage({ clubName }: { clubName: string }) {
  return (
    <div className="page-stack">
      <PageHeader eyebrow="THE STORIES YOU’VE SHARED" title="Books we’ve read" description={`A growing record of ${clubName}’s shared reading history. Title and author lookup will make adding real books quick.`} action={<button className="button button-primary" type="button" disabled title="Available when the book catalog feature is connected">＋ Add a club read</button>} />
      <section className="list-card">
        <div className="list-card-heading"><h2>Reading history</h2><span className="sample-label">DEMO DATA</span></div>
        <div className="book-list-item"><div className="mini-cover cover-green" aria-hidden="true">TEST<br />BOOK<br />01</div><div className="list-item-copy"><h3>Test Book 01</h3><p>Sample Author · Sample edition</p><p className="muted">Added to demo reading history</p></div><span className="status-pill status-read">READ TOGETHER</span></div>
        <div className="empty-hint"><span aria-hidden="true">✳</span> When connected, you’ll be able to type a title, find a real book, and save it to this club’s reusable catalog.</div>
      </section>
    </div>
  )
}

function RecommendationsPage({ clubName }: { clubName: string }) {
  return (
    <div className="page-stack">
      <PageHeader eyebrow="IDEAS FOR THE NEXT CHAPTER" title="Book ideas" description={`Recommendations shared with ${clubName}. Members will be able to search for a book and add it with its catalog details.`} action={<button className="button button-primary" type="button" disabled title="Available when recommendations are connected">＋ Suggest a book</button>} />
      <section className="list-card empty-state-card"><div className="empty-illustration" aria-hidden="true">✳</div><h2>Every great read starts somewhere.</h2><p>Book suggestions will gather here, ready for your club to consider.</p><span className="sample-label">PREVIEW — NOT CONNECTED</span></section>
    </div>
  )
}

function SettingsPage({ clubName }: { clubName: string }) {
  return (
    <div className="page-stack">
      <PageHeader eyebrow="MAKE IT YOURS" title="Club settings" description="Manage the details and people for the club you currently have selected." />
      <section className="settings-card"><div className="settings-initial" aria-hidden="true">{clubName.charAt(0).toUpperCase()}</div><div><span className="sample-label">CURRENT PREVIEW CLUB</span><h2>{clubName}</h2><p>Club profile, invitations, roles, and privacy settings will be available after account and Firebase setup.</p></div></section>
    </div>
  )
}

function CreateClubPage({ onCreate }: { onCreate: (name: string) => void }) {
  const navigate = useNavigate()
  const [clubName, setClubName] = useState('')
  const [created, setCreated] = useState(false)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = clubName.trim()
    if (!name) return
    onCreate(name)
    setCreated(true)
    navigate('/home')
  }

  return (
    <div className="page-stack narrow-page">
      <PageHeader eyebrow="A NEW LITTLE CORNER" title="Start a book club" description="Give your club a name. You’ll be able to invite readers once accounts are connected." />
      <form className="form-card" onSubmit={handleSubmit}>
        <label htmlFor="new-club-name">Club name</label>
        <input id="new-club-name" autoComplete="organization" maxLength={80} required value={clubName} onChange={(event) => setClubName(event.target.value)} placeholder="e.g. The Sunday Book Circle" />
        <p className="field-help">This preview creates a temporary club in this browser session only.</p>
        <button className="button button-primary" type="submit">Create preview club</button>
        {created && <p role="status" className="success-message">Preview club created. It has not been saved to an account.</p>}
      </form>
      <Link className="text-link back-link" to="/home">← Back to your club</Link>
    </div>
  )
}

function JoinClubPage() {
  const [invite, setInvite] = useState('')
  const [submitted, setSubmitted] = useState(false)
  return (
    <div className="page-stack narrow-page">
      <PageHeader eyebrow="A SEAT AT THE TABLE" title="Join a club" description="Use the private invitation link or code shared by a club owner or admin." />
      <form className="form-card" onSubmit={(event) => { event.preventDefault(); setSubmitted(true) }}>
        <label htmlFor="invite-code">Invitation link or code</label>
        <input id="invite-code" autoComplete="off" required value={invite} onChange={(event) => setInvite(event.target.value)} placeholder="Paste your invite here" />
        <p className="field-help">Invitation validation will be connected with secure account membership.</p>
        <button className="button button-primary" type="submit">Check invitation</button>
        {submitted && <p role="status" className="info-message">This is a preview. Invitations will work after account and Firebase setup.</p>}
      </form>
      <Link className="text-link back-link" to="/home">← Back to your club</Link>
    </div>
  )
}

function NotFoundPage() {
  return <div className="not-found"><Eyebrow>WRONG TURN?</Eyebrow><h1>This page wandered off.</h1><p className="page-intro">Let’s get you back to your reading room.</p><Link className="button button-primary" to="/home">Back home</Link></div>
}

export default App
