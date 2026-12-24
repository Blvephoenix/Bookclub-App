import { useEffect, useState, type FormEvent } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { useNavigate } from 'react-router-dom'
import { buildInvitationUrl } from '../lib/invitations'
import { callFunction, canManageClub, friendlyError, useBillingStatus, useClubDoc, useClubMembers, type ClubMember } from '../lib/club'
import { Avatar } from '../ui/Avatar'
import { useConfirm } from '../ui/confirm'
import { Icon } from '../ui/Icon'
import type { PageProps } from './types'

type Invitation = {
  id: string
  expiresAt?: { toDate: () => Date }
  maxUses: number
  useCount: number
  revokedAt: unknown
}

const roleLabels = { owner: 'Organizer', admin: 'Co-organizer', member: 'Member' } as const
const PRICE_LABEL = import.meta.env.VITE_PRO_PRICE_LABEL || '$3.99 a month'

export function ClubSettingsPage(props: PageProps) {
  const { club } = props
  const canManage = canManageClub(club)
  return (
    <div className="page-stack narrow-page wide-narrow">
      <div className="page-header">
        <div>
          <p className="eyebrow">MAKE IT YOURS</p>
          <h1>Club settings</h1>
          <p className="page-intro">{canManage ? `Invite people and look after ${club.clubName}.` : `Details and members of ${club.clubName}.`}</p>
        </div>
      </div>
      {canManage && <InviteSection {...props} />}
      {canManage && <ClubDetailsSection {...props} />}
      <MembersSection {...props} />
      <PlanSection {...props} />
    </div>
  )
}

function InviteSection({ services, club }: PageProps) {
  const [invitations, setInvitations] = useState<Invitation[] | null>(null)
  const [link, setLink] = useState<{ url: string; people: number } | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [now] = useState(() => Date.now())
  const confirm = useConfirm()

  useEffect(() => onSnapshot(collection(services.firestore, 'clubs', club.clubId, 'invitations'), (snapshot) => {
    setInvitations(snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }) as Invitation))
  }, () => setError('We couldn’t load your invitations.')), [club.clubId, services.firestore])

  async function createLink(people: number) {
    setBusy(true)
    setError(null)
    setCopied(false)
    try {
      const result = await callFunction<{ clubId: string; maxUses: number }, { token: string }>(services, 'createClubInvitation', { clubId: club.clubId, maxUses: people })
      setLink({ url: buildInvitationUrl(window.location.origin, result.token), people })
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t create an invitation. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  async function copyLink() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link.url)
      setCopied(true)
    } catch {
      setError('Copying didn’t work in this browser. Press and hold the link to copy it.')
    }
  }

  async function shareLink() {
    if (!link) return
    try {
      await navigator.share({ title: `Join ${club.clubName} on LitSync`, text: `You’re invited to join ${club.clubName}, our book club’s private space on LitSync.`, url: link.url })
    } catch { /* the person closed the share sheet */ }
  }

  async function revoke(invitation: Invitation) {
    if (!(await confirm({ title: 'Turn off this invitation?', message: 'Anyone who hasn’t used the link yet won’t be able to join with it.', confirmLabel: 'Turn off', danger: true }))) return
    setBusy(true)
    setError(null)
    try {
      await callFunction(services, 'revokeClubInvitation', { clubId: club.clubId, invitationId: invitation.id })
      setLink(null)
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t turn off that invitation.'))
    } finally {
      setBusy(false)
    }
  }

  const active = (invitations ?? []).filter((invitation) => !invitation.revokedAt
    && invitation.useCount < invitation.maxUses
    && (!invitation.expiresAt || invitation.expiresAt.toDate().getTime() > now))
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  return (
    <section className="list-card">
      <div className="list-card-heading"><h2><Icon name="mail" size={20} /> Invite people</h2></div>
      <p className="settings-description">Send a private link by text or email. People tap it, sign in, and they’re in. Links work for 7 days.</p>
      <div className="button-row">
        <button className="button button-primary" type="button" disabled={busy} onClick={() => void createLink(30)}><Icon name="users" size={16} /> Get a link for the whole club</button>
        <button className="button button-outline" type="button" disabled={busy} onClick={() => void createLink(1)}><Icon name="user" size={16} /> Invite one person</button>
      </div>
      {link && (
        <div className="invite-link-panel" role="status">
          <label htmlFor="new-invite-link">{link.people === 1 ? 'Your link for one person' : `Your club link (up to ${link.people} people)`}</label>
          <input id="new-invite-link" readOnly value={link.url} onFocus={(event) => event.currentTarget.select()} />
          <div className="button-row">
            <button className="button button-soft" type="button" onClick={() => void copyLink()}><Icon name={copied ? 'check' : 'copy'} size={16} /> {copied ? 'Copied!' : 'Copy link'}</button>
            {canShare && <button className="button button-soft" type="button" onClick={() => void shareLink()}><Icon name="share" size={16} /> Share…</button>}
          </div>
          <p className="field-help">Copy it now — to keep your club private, we can’t show this link again. You can always make a new one.</p>
        </div>
      )}
      {active.length > 0 && (
        <ul className="invitation-list">
          {active.map((invitation) => (
            <li className="invitation-item" key={invitation.id}>
              <span>
                <strong>{invitation.maxUses === 1 ? 'Link for one person' : 'Club link'}</strong>
                <small>{invitation.maxUses === 1 ? 'Not used yet' : `${invitation.useCount} of ${invitation.maxUses} joined`}{invitation.expiresAt ? ` · works until ${invitation.expiresAt.toDate().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}</small>
              </span>
              <button className="text-button" type="button" disabled={busy} onClick={() => void revoke(invitation)}>Turn off</button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="auth-error" role="alert">{error}</p>}
    </section>
  )
}

function ClubDetailsSection({ services, club }: PageProps) {
  const clubDoc = useClubDoc(services, club.clubId)
  const [name, setName] = useState(club.clubName)
  const [description, setDescription] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  useEffect(() => {
    if (clubDoc && !loaded) {
      setName(clubDoc.name)
      setDescription(clubDoc.description)
      setLoaded(true)
    }
  }, [clubDoc, loaded])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      await callFunction(services, 'updateClub', { clubId: club.clubId, name: name.trim(), description: description.trim() })
      setMessage({ kind: 'ok', text: 'Saved.' })
    } catch (cause) {
      setMessage({ kind: 'error', text: friendlyError(cause, 'We couldn’t save those changes.') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="list-card">
      <div className="list-card-heading"><h2><Icon name="edit" size={20} /> Club details</h2></div>
      <form className="settings-form" onSubmit={(event) => void save(event)}>
        <label htmlFor="settings-club-name">Club name</label>
        <input id="settings-club-name" required minLength={2} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
        <label htmlFor="settings-club-description">About the club <span className="optional-label">OPTIONAL</span></label>
        <textarea id="settings-club-description" rows={2} maxLength={300} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="When you meet, what you like to read…" />
        {message && <p className={message.kind === 'ok' ? 'success-message' : 'auth-error'} role={message.kind === 'ok' ? 'status' : 'alert'}>{message.text}</p>}
        <button className="button button-soft" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save details'}</button>
      </form>
    </section>
  )
}

function MembersSection({ services, club, currentUid }: PageProps) {
  const navigate = useNavigate()
  const confirm = useConfirm()
  const members = useClubMembers(services, club.clubId)
  const [newOwnerUid, setNewOwnerUid] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const isOwner = club.role === 'owner'
  const others = (members ?? []).filter((member) => member.uid !== currentUid)

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await action()
    } catch (cause) {
      setError(friendlyError(cause, fallback))
    } finally {
      setBusy(false)
    }
  }

  async function changeRole(member: ClubMember, role: 'admin' | 'member') {
    const promote = role === 'admin'
    if (!(await confirm({
      title: promote ? `Make ${member.displayName} a co-organizer?` : `Remove ${member.displayName} as co-organizer?`,
      message: promote ? 'Co-organizers can plan gatherings, manage books, and invite or remove members.' : 'They will stay in the club as a regular member.',
      confirmLabel: promote ? 'Make co-organizer' : 'Remove role',
    }))) return
    await run(async () => {
      await callFunction(services, 'setMemberRole', { clubId: club.clubId, memberUid: member.uid, role })
      setNotice(promote ? `${member.displayName} is now a co-organizer.` : `${member.displayName} is now a regular member.`)
    }, 'We couldn’t change that role.')
  }

  async function remove(member: ClubMember) {
    if (!(await confirm({ title: `Remove ${member.displayName} from the club?`, message: 'They will lose access right away, and invitation links you’ve already shared won’t let them back in. Books and ideas they added stay, shown as from “a former member.”', confirmLabel: 'Remove', danger: true }))) return
    await run(async () => {
      await callFunction(services, 'removeClubMember', { clubId: club.clubId, memberUid: member.uid })
      setNotice(`${member.displayName} was removed.`)
    }, 'We couldn’t remove that member.')
  }

  async function transfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = others.find((member) => member.uid === newOwnerUid)
    if (!next) return
    if (!(await confirm({ title: `Hand the club over to ${next.displayName}?`, message: 'They become the organizer. You stay on as a co-organizer.', confirmLabel: 'Hand over' }))) return
    await run(async () => {
      await callFunction(services, 'transferClubOwnership', { clubId: club.clubId, newOwnerUid: next.uid })
      setNotice(`${next.displayName} is now the organizer.`)
    }, 'We couldn’t hand over the club.')
  }

  async function leave() {
    const lastOne = isOwner && (members?.length ?? 0) === 1
    if (!(await confirm({
      title: `Leave ${club.clubName}?`,
      message: lastOne ? 'You’re the only member, so the club will be put away. You can delete it for good from your account page.' : 'Your profile will be removed from this club. Books and ideas you added stay, shown as from “a former member.”',
      confirmLabel: 'Leave club',
      danger: true,
    }))) return
    await run(async () => {
      const result = await callFunction<{ clubId: string }, { archived: boolean }>(services, 'leaveClub', { clubId: club.clubId })
      navigate(result.archived ? '/account' : '/home')
    }, 'We couldn’t take you out of the club. If you’re the organizer, hand the club over first.')
  }

  const mustTransferFirst = isOwner && others.length > 0

  return (
    <section className="list-card">
      <div className="list-card-heading"><h2><Icon name="users" size={20} /> Members</h2><span className="sample-label">{members?.length ?? '…'} IN THE CLUB</span></div>
      {members === null ? <p className="field-help" role="status">Loading members…</p> : (
        <ul className="club-member-list">
          {members.map((member) => {
            const isSelf = member.uid === currentUid
            const canRemove = !isSelf && member.role !== 'owner' && (isOwner || (club.role === 'admin' && member.role === 'member'))
            return (
              <li key={member.uid} className="club-member-row">
                <Avatar name={member.displayName} photoURL={member.photoURL} size="small" />
                <span className="club-member-name">{member.displayName}{isSelf && <small>YOU</small>}</span>
                <span className={`member-role role-${member.role}`}>{roleLabels[member.role]}</span>
                <span className="club-member-actions">
                  {isOwner && !isSelf && member.role === 'member' && <button className="text-button text-button-calm" type="button" disabled={busy} onClick={() => void changeRole(member, 'admin')}>Make co-organizer</button>}
                  {isOwner && !isSelf && member.role === 'admin' && <button className="text-button text-button-calm" type="button" disabled={busy} onClick={() => void changeRole(member, 'member')}>Remove role</button>}
                  {canRemove && <button className="text-button" type="button" disabled={busy} onClick={() => void remove(member)}>Remove</button>}
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {notice && <p role="status" className="success-message">{notice}</p>}
      {error && <p role="alert" className="auth-error">{error}</p>}

      {isOwner && others.length > 0 && (
        <form className="ownership-transfer-form" onSubmit={(event) => void transfer(event)}>
          <label htmlFor="new-club-owner">Hand the club over to someone else</label>
          <div className="ownership-transfer-controls">
            <select id="new-club-owner" value={newOwnerUid} onChange={(event) => setNewOwnerUid(event.target.value)} required>
              <option value="">Choose a member</option>
              {others.map((member) => <option value={member.uid} key={member.uid}>{member.displayName}</option>)}
            </select>
            <button className="button button-soft" type="submit" disabled={busy || !newOwnerUid}>Hand over</button>
          </div>
        </form>
      )}

      <div className="leave-club-section">
        <button className="text-button" type="button" disabled={busy || mustTransferFirst} onClick={() => void leave()}><Icon name="logout" size={14} /> Leave this club</button>
        {mustTransferFirst && <p className="field-help">You’re the organizer — hand the club over to someone else before leaving.</p>}
      </div>
    </section>
  )
}

function PlanSection({ services, club }: PageProps) {
  const { status } = useBillingStatus(services, club.clubId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isOwner = club.role === 'owner'

  async function open(functionName: 'createCheckoutSession' | 'createBillingPortalSession') {
    setBusy(true)
    setError(null)
    try {
      const result = await callFunction<{ clubId: string; origin: string }, { url: string }>(services, functionName, { clubId: club.clubId, origin: window.location.origin })
      window.location.assign(result.url)
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t open the payment page. Please try again.'))
      setBusy(false)
    }
  }

  if (!status) return null
  const remaining = Math.max(status.aiLimit - status.aiUsed, 0)

  const isPro = status.plan === 'pro'

  return (
    <section className="list-card plan-card">
      <div className="list-card-heading">
        <h2><Icon name="crown" size={20} /> Plan</h2>
        <span className={`sample-label${isPro ? ' plan-pro' : ''}`}>{isPro ? 'LITSYNC PRO' : 'FREE PLAN'}</span>
      </div>
      {isPro ? (
        <p className="settings-description">Your club has LitSync Pro{status.renewsAt ? ` — renews ${new Date(status.renewsAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}` : ''}. Thank you for supporting the app!</p>
      ) : (
        <>
          <p className="settings-description">The free plan covers everything your club needs day to day. <strong>LitSync Pro</strong> ({status.billingEnabled ? PRICE_LABEL : 'coming soon'} — one subscription for the whole club, members never pay) adds:</p>
          <ul className="plan-list">
            <li><Icon name="lock" size={16} /> 300 AI helper requests a month instead of 10</li>
            <li><Icon name="lock" size={16} /> Secret Santa name drawing</li>
            <li><Icon name="lock" size={16} /> Email reminders the day before each gathering</li>
          </ul>
        </>
      )}
      <p className="field-help"><Icon name="sparkles" size={14} /> AI helper: {remaining} of {status.aiLimit} requests left this month.</p>
      {!isPro && !status.billingEnabled && (
        <div className="coming-soon">
          <button className="button button-primary" type="button" disabled aria-describedby="plan-coming-soon"><Icon name="lock" size={16} /> Upgrade to LitSync Pro</button>
          <p id="plan-coming-soon" className="field-help"><strong>Coming soon.</strong> Subscribing isn’t open yet — nothing to pay and nothing to set up for now.</p>
        </div>
      )}
      {status.billingEnabled && isOwner && (
        isPro
          ? <button className="button button-outline" type="button" disabled={busy} onClick={() => void open('createBillingPortalSession')}>Manage billing</button>
          : <button className="button button-primary" type="button" disabled={busy} onClick={() => void open('createCheckoutSession')}>{busy ? 'Opening…' : 'Upgrade to LitSync Pro'}</button>
      )}
      {status.billingEnabled && !isOwner && !isPro && <p className="field-help">Only the club organizer can upgrade.</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
    </section>
  )
}
