import { useEffect, useState, type FormEvent } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import type { ReadyAuthSession } from '../lib/auth/useAuthSession'
import { callFunction, friendlyError } from '../lib/club'
import type { FirebaseServices } from '../lib/firebase/client'
import { bringProfile, fullestProfile, ownProfiles, type OwnProfile } from '../lib/otherClubs'
import { extractInviteToken, readInviteFromLocation } from '../lib/invitations'
import { LegalLinks } from './LegalPages'
import { useConfirm } from '../ui/confirm'
import { Icon } from '../ui/Icon'

function functionMessage(cause: unknown, fallback: string): string {
  if (typeof cause === 'object' && cause !== null && 'code' in cause) {
    const code = String((cause as { code: unknown }).code)
    if (code.includes('already-exists')) return 'You’re already a member of that club.'
    if (code.includes('not-found')) return 'That invitation isn’t valid any more. Ask your organizer for a new link.'
    if (code.includes('resource-exhausted')) return 'That invitation has already been used. Ask your organizer for a new link.'
  }
  return friendlyError(cause, fallback)
}

/** Email-link accounts have no name yet, so we ask once before creating or joining a club. */
function NameField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <>
      <label htmlFor="account-your-name">Your name</label>
      <input id="account-your-name" autoComplete="name" required maxLength={80} value={value} onChange={(event) => onChange(event.target.value)} placeholder="How your club knows you" />
    </>
  )
}

/** Offers to copy an existing profile into the club being joined or started. */
function useProfileToBring(session: ReadyAuthSession) {
  const [profile, setProfile] = useState<OwnProfile | null>(null)
  const [bring, setBring] = useState(true)
  const { services, user } = session
  const uid = user?.uid
  useEffect(() => {
    if (!uid) return
    let cancelled = false
    ownProfiles(services, uid).then((profiles) => { if (!cancelled) setProfile(fullestProfile(profiles)) }, () => undefined)
    return () => { cancelled = true }
  }, [services, uid])
  return {
    field: profile && (
      <div>
        <label className="checkbox-label"><input type="checkbox" checked={bring} onChange={(event) => setBring(event.target.checked)} /> Bring my profile from {profile.clubName}</label>
        <p className="field-help">Your birthday, favorites and gift ideas. Members of the new club will be able to see them.</p>
      </div>
    ),
    /** Joining has already worked by now, so a failed copy is not worth an error: they can fill it in by hand. */
    copyTo: async (clubId: string) => { if (profile && bring && uid) await bringProfile(services, clubId, uid, profile).catch(() => undefined) },
  }
}

export function CreateClubForm({ session, onCreated }: { session: ReadyAuthSession; onCreated: (clubId: string) => void }) {
  const navigate = useNavigate()
  const needsName = !session.user?.displayName
  const [yourName, setYourName] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const ownProfile = useProfileToBring(session)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      if (needsName) await session.setDisplayName(yourName)
      const result = await callFunction<{ name: string; description: string; timezone: string }, { clubId: string }>(session.services, 'createClub', {
        name: name.trim(),
        description: description.trim(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      })
      await ownProfile.copyTo(result.clubId)
      onCreated(result.clubId)
      navigate('/home')
    } catch (cause) {
      setError(functionMessage(cause, 'We couldn’t create the club. Please check the name and try again.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page-stack narrow-page">
      <div className="page-header"><div><p className="eyebrow">A NEW LITTLE CORNER</p><h1>Start a book club</h1><p className="page-intro">Your club is private. You’ll be the organizer and can invite people next.</p></div></div>
      <form className="form-card" onSubmit={(event) => void handleSubmit(event)}>
        {needsName && <NameField value={yourName} onChange={setYourName} />}
        <label htmlFor="firebase-club-name">Club name</label>
        <input id="firebase-club-name" autoComplete="off" maxLength={80} minLength={2} required value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. The Sunday Book Circle" />
        <label htmlFor="firebase-club-description">A little about your club <span className="optional-label">OPTIONAL</span></label>
        <textarea id="firebase-club-description" maxLength={300} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="When you meet, what you like to read…" />
        {ownProfile.field}
        {error && <p role="alert" className="auth-error">{error}</p>}
        <button className="button button-primary" disabled={saving} type="submit">{saving ? 'Creating…' : 'Create private club'}</button>
      </form>
      <Link className="text-link back-link" to="/home"><Icon name="arrowLeft" size={14} /> Back</Link>
    </div>
  )
}

export function JoinClubForm({ session, onJoined }: { session: ReadyAuthSession; onJoined: (clubId: string) => void }) {
  const navigate = useNavigate()
  const needsName = !session.user?.displayName
  const [yourName, setYourName] = useState('')
  const [token, setToken] = useState(() => readInviteFromLocation())
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const ownProfile = useProfileToBring(session)
  const cameWithInvite = useState(() => Boolean(readInviteFromLocation()))[0]

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      if (needsName) await session.setDisplayName(yourName)
      const result = await callFunction<{ token: string }, { clubId: string }>(session.services, 'redeemClubInvitation', { token: extractInviteToken(token) })
      await ownProfile.copyTo(result.clubId)
      onJoined(result.clubId)
      navigate('/home')
    } catch (cause) {
      setError(functionMessage(cause, 'We couldn’t use that invitation. Ask your organizer for a new link.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page-stack narrow-page">
      <div className="page-header"><div><p className="eyebrow">A SEAT AT THE TABLE</p><h1>{cameWithInvite ? 'You’re invited!' : 'Join a club'}</h1><p className="page-intro">{cameWithInvite ? 'One more tap and you’re in.' : 'Paste the invitation link your organizer sent you.'}</p></div></div>
      <form className="form-card" onSubmit={(event) => void handleSubmit(event)}>
        {needsName && <NameField value={yourName} onChange={setYourName} />}
        <div className={cameWithInvite ? 'visually-hidden' : undefined}>
          <label htmlFor="firebase-invite-token">Invitation link</label>
          <input id="firebase-invite-token" autoComplete="off" required value={token} onChange={(event) => setToken(event.target.value)} placeholder="Paste your invitation here" />
        </div>
        {ownProfile.field}
        {error && <p role="alert" className="auth-error">{error}</p>}
        <button className="button button-primary" disabled={saving} type="submit">{saving ? 'Joining…' : 'Join the club'}</button>
      </form>
      <Link className="text-link back-link" to="/home"><Icon name="arrowLeft" size={14} /> Back</Link>
    </div>
  )
}

type ArchivedClub = { clubId: string; clubName: string }

export function AccountPage({ session, uid }: { session: ReadyAuthSession; uid: string }) {
  const services: FirebaseServices = session.services
  const confirm = useConfirm()
  const navigate = useNavigate()
  const [archived, setArchived] = useState<ArchivedClub[] | null>(null)
  // If deleting stops partway the page around this one changes, so the reason travels with the address.
  const carriedError = (useLocation().state as { accountError?: string } | null)?.accountError
  const [error, setError] = useState<string | null>(carriedError ?? null)
  const [busy, setBusy] = useState(false)
  const [needsReauth, setNeedsReauth] = useState(false)

  useEffect(() => onSnapshot(collection(services.firestore, 'users', uid, 'archivedClubs'), (snapshot) => {
    setArchived(snapshot.docs.map((entry) => ({ clubId: entry.id, clubName: typeof entry.data().clubName === 'string' ? entry.data().clubName as string : 'Book club' })))
  }, () => setArchived([])), [services.firestore, uid])

  async function deleteArchived(club: ArchivedClub) {
    if (!(await confirm({ title: `Delete “${club.clubName}” for good?`, message: 'All of its books, gatherings and history will be erased. This can’t be undone.', confirmLabel: 'Delete forever', danger: true }))) return
    setBusy(true)
    setError(null)
    try {
      await callFunction(services, 'deleteArchivedClub', { clubId: club.clubId, confirmationName: club.clubName })
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t delete that club.'))
    } finally {
      setBusy(false)
    }
  }

  /** Asks the server to delete the account. Returns the clubs it wants confirmed first, if any. */
  async function requestDeletion(eraseClubIds: string[]): Promise<{ clubId: string; name: string }[] | null> {
    try {
      await callFunction(services, 'deleteAccount', { eraseClubIds })
      return null
    } catch (cause) {
      const details = typeof cause === 'object' && cause !== null && 'details' in cause ? (cause as { details?: { reason?: string; clubs?: { clubId: string; name: string }[] } }).details : undefined
      if (details?.reason === 'confirm-erase-clubs' && Array.isArray(details.clubs)) return details.clubs
      throw cause
    }
  }

  async function deleteAccount() {
    if (!(await confirm({ title: 'Delete your account?', message: 'You’ll be removed from every club, and your replies, ratings and comments are deleted. Books and ideas you added stay, shown as from “a former member.” This can’t be undone.', confirmLabel: 'Delete my account', danger: true }))) return
    setBusy(true)
    setError(null)
    setNeedsReauth(false)
    try {
      const clubs = await requestDeletion([])
      if (clubs) {
        const names = clubs.map((club) => `“${club.name}”`).join(', ')
        const agreed = await confirm({
          title: clubs.length === 1 ? 'This also erases a club' : `This also erases ${clubs.length} clubs`,
          message: `Nobody else belongs to ${names}, so ${clubs.length === 1 ? 'it' : 'they'} would be deleted for good along with your account, including all books, gatherings and history.`,
          confirmLabel: 'Erase and delete my account',
          danger: true,
        })
        if (!agreed) return
        if (await requestDeletion(clubs.map((club) => club.clubId))) throw new Error('Your clubs changed while you were deciding. Please try again.')
      }
      navigate('/goodbye', { replace: true })
      await session.signOut()
    } catch (cause) {
      const message = typeof cause === 'object' && cause !== null && 'message' in cause ? String((cause as { message: unknown }).message).toLowerCase() : ''
      if (message.includes('sign in again')) {
        setNeedsReauth(true)
        setError('For your security, please confirm it’s you, and then try again within ten minutes.')
      } else if (message.includes('transfer ownership')) {
        setError('You organize a club that still has other members. Hand it over to someone else first (Club settings → Members).')
      } else {
        const accountError = friendlyError(cause, 'We couldn’t finish deleting your account. Please try again.')
        setError(accountError)
        navigate('/account', { replace: true, state: { accountError } })
      }
    } finally {
      setBusy(false)
    }
  }


  const user = session.user
  const isGoogle = user?.providerData.some((provider) => provider.providerId === 'google.com')

  return (
    <div className="page-stack narrow-page wide-narrow">
      <div className="page-header"><div><p className="eyebrow">YOUR ACCOUNT</p><h1>Account</h1></div></div>

      <section className="list-card">
        <div className="list-card-heading"><h2><Icon name="user" size={20} /> Signed in as</h2></div>
        <p className="settings-description"><strong>{user?.displayName || 'Reader'}</strong>{user?.email ? ` · ${user.email}` : ''}</p>
        <div className="button-row">
          <Link className="button button-soft" to="/create-club"><Icon name="plus" size={16} /> Start another club</Link>
          <Link className="button button-soft" to="/join"><Icon name="mail" size={16} /> Join with an invitation</Link>
          <button className="button button-outline" type="button" onClick={() => void session.signOut()}><Icon name="logout" size={16} /> Sign out</button>
        </div>
      </section>

      {archived && archived.length > 0 && (
        <section className="list-card">
          <div className="list-card-heading"><h2>Put-away clubs</h2></div>
          <p className="settings-description">These clubs were put away when you, the last member, left. You can delete them for good.</p>
          <ul className="club-member-list">
            {archived.map((club) => (
              <li className="club-member-row" key={club.clubId}>
                <span className="club-member-name">{club.clubName}</span>
                <button className="text-button" type="button" disabled={busy} onClick={() => void deleteArchived(club)}><Icon name="trash" size={14} /> Delete forever</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="list-card danger-card">
        <div className="list-card-heading"><h2>Delete account</h2></div>
        <p className="settings-description">This removes your account and takes you out of every club.</p>
        {error && <p role="alert" className="auth-error">{error}</p>}
        <div className="button-row">
          {needsReauth && isGoogle && <button className="button button-outline" type="button" onClick={() => void session.reauthenticateWithGoogle()}>Confirm it’s me with Google</button>}
          {needsReauth && !isGoogle && <button className="button button-outline" type="button" onClick={() => void session.signOut()}>Sign out and back in</button>}
          <button className="button button-danger" type="button" disabled={busy} onClick={() => void deleteAccount()}>{busy ? 'Working…' : 'Delete my account'}</button>
        </div>
      </section>
      <LegalLinks />
    </div>
  )
}

/** Shown once an account has been deleted and signed out. */
export function GoodbyePage() {
  return (
    <main className="auth-page">
      <div className="auth-card" role="status">
        <h1>Your account was deleted</h1>
        <p className="auth-description">Everything tied to your account has been removed. Thank you for reading with us.</p>
        <Link className="button button-outline" to="/">Back to LitSync</Link>
      </div>
    </main>
  )
}
