import { useEffect, useState, type FormEvent } from 'react'
import { addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { Link } from 'react-router-dom'
import { callFunction, canManageClub, friendlyError, memberName, useBillingStatus, useClubMembers, type ClubMember } from '../lib/club'
import { Avatar } from '../ui/Avatar'
import { useConfirm } from '../ui/confirm'
import { Icon } from '../ui/Icon'
import type { PageProps } from './types'

type Exchange = {
  id: string
  name: string
  budget: string
  exchangeDate: string
  notes: string
  status: 'signup' | 'drawn'
}
type Participant = { uid: string; wishNote: string }

export function GiftExchangePage(props: PageProps) {
  const { services, club } = props
  const members = useClubMembers(services, club.clubId)
  const [exchanges, setExchanges] = useState<Exchange[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const canManage = canManageClub(club)

  useEffect(() => onSnapshot(collection(services.firestore, 'clubs', club.clubId, 'exchanges'), (snapshot) => {
    setExchanges(snapshot.docs
      .map((entry) => {
        const data = entry.data()
        return {
          id: entry.id,
          name: typeof data.name === 'string' ? data.name : 'Gift exchange',
          budget: typeof data.budget === 'string' ? data.budget : '',
          exchangeDate: typeof data.exchangeDate === 'string' ? data.exchangeDate : '',
          notes: typeof data.notes === 'string' ? data.notes : '',
          status: data.status === 'drawn' ? 'drawn' as const : 'signup' as const,
          createdAtMs: typeof data.createdAt?.toMillis === 'function' ? data.createdAt.toMillis() as number : Date.now(),
        }
      })
      .sort((left, right) => right.createdAtMs - left.createdAtMs))
    setError(null)
  }, () => {
    setExchanges([])
    setError('We couldn’t load gift exchanges.')
  }), [club.clubId, services.firestore])

  return (
    <div className="page-stack narrow-page wide-narrow">
      <div className="page-header">
        <div>
          <p className="eyebrow">GIVING MADE EASY</p>
          <h1>Gift exchange</h1>
          <p className="page-intro">Run a Secret Santa for {club.clubName}. Everyone who joins is secretly matched with someone to buy for.</p>
        </div>
        {canManage && !creating && <button className="button button-primary" type="button" onClick={() => setCreating(true)}><Icon name="plus" size={16} /> Start an exchange</button>}
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {creating && <ExchangeForm {...props} onDone={() => setCreating(false)} />}
      {exchanges === null ? <p className="field-help" role="status">Loading…</p> : exchanges.length === 0 && !creating ? (
        <section className="list-card empty-state-card">
          <div className="empty-illustration" aria-hidden="true"><Icon name="gift" size={26} /></div>
          <h2>No gift exchange yet.</h2>
          <p>{canManage ? 'Start one, let people join, then draw names with one tap.' : 'When an organizer starts one, you can join here.'}</p>
          {canManage && <button className="button button-primary" type="button" onClick={() => setCreating(true)}><Icon name="plus" size={16} /> Start an exchange</button>}
        </section>
      ) : exchanges.map((exchange) => <ExchangeCard key={exchange.id} {...props} exchange={exchange} members={members ?? []} />)}
      <p className="privacy-note"><Icon name="lock" size={14} /> Matches are secret. Only you can see who you’re buying for — not even the organizer can look.</p>
    </div>
  )
}

function ExchangeForm({ services, club, currentUid, onDone }: PageProps & { onDone: () => void }) {
  const [name, setName] = useState(`Secret Santa ${new Date().getFullYear()}`)
  const [budget, setBudget] = useState('')
  const [exchangeDate, setExchangeDate] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await addDoc(collection(services.firestore, 'clubs', club.clubId, 'exchanges'), {
        name: name.trim().slice(0, 80),
        budget: budget.trim().slice(0, 40),
        exchangeDate: exchangeDate.trim().slice(0, 40),
        notes: notes.trim().slice(0, 1000),
        status: 'signup',
        createdBy: currentUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      onDone()
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t start the exchange. Please try again.'))
      setBusy(false)
    }
  }

  return (
    <form className="form-card" onSubmit={(event) => void submit(event)}>
      <h2 className="form-section-title">New gift exchange</h2>
      <label htmlFor="exchange-name">Name</label>
      <input id="exchange-name" required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
      <label htmlFor="exchange-budget">Spending limit <span className="optional-label">OPTIONAL</span></label>
      <input id="exchange-budget" maxLength={40} value={budget} onChange={(event) => setBudget(event.target.value)} placeholder="e.g. $20" />
      <label htmlFor="exchange-date">When gifts are exchanged <span className="optional-label">OPTIONAL</span></label>
      <input id="exchange-date" maxLength={40} value={exchangeDate} onChange={(event) => setExchangeDate(event.target.value)} placeholder="e.g. At our December 18 gathering" />
      <label htmlFor="exchange-notes">Anything else people should know <span className="optional-label">OPTIONAL</span></label>
      <textarea id="exchange-notes" rows={2} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="e.g. Wrap it and don’t sign your name!" />
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="button-row">
        <button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Starting…' : 'Start exchange'}</button>
        <button className="button button-outline" type="button" onClick={onDone}>Cancel</button>
      </div>
    </form>
  )
}

function ExchangeCard({ services, club, currentUid, exchange, members }: PageProps & { exchange: Exchange; members: ClubMember[] }) {
  const confirm = useConfirm()
  const basePath = ['clubs', club.clubId, 'exchanges', exchange.id] as const
  const [participants, setParticipants] = useState<Participant[] | null>(null)
  const [recipientUid, setRecipientUid] = useState<string | null>(null)
  const [matchChanged, setMatchChanged] = useState(false)
  const [wishNote, setWishNote] = useState('')
  const [wishSaved, setWishSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canManage = canManageClub(club)
  const drawn = exchange.status === 'drawn'
  const { status: billing } = useBillingStatus(services, club.clubId)
  const locked = billing !== null && billing.plan !== 'pro'

  useEffect(() => onSnapshot(collection(services.firestore, ...basePath, 'participants'), (snapshot) => {
    const next = snapshot.docs.map((entry) => ({ uid: entry.id, wishNote: typeof entry.data().wishNote === 'string' ? entry.data().wishNote as string : '' }))
    setParticipants(next)
    const mine = next.find((participant) => participant.uid === currentUid)
    if (mine) setWishNote((current) => current || mine.wishNote)
  }, () => setParticipants([])), [club.clubId, currentUid, exchange.id, services.firestore]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!drawn) { setRecipientUid(null); return }
    return onSnapshot(doc(services.firestore, ...basePath, 'assignments', currentUid), (snapshot) => {
      const data = snapshot.data()
      setRecipientUid(typeof data?.recipientUid === 'string' ? data.recipientUid : '')
      setMatchChanged(Boolean(data?.reassignedAt))
    }, () => setRecipientUid(''))
  }, [club.clubId, currentUid, drawn, exchange.id, services.firestore]) // eslint-disable-line react-hooks/exhaustive-deps

  const joined = participants?.some((participant) => participant.uid === currentUid) ?? false
  const recipient = recipientUid ? members.find((member) => member.uid === recipientUid) : undefined
  const recipientWish = recipientUid ? participants?.find((participant) => participant.uid === recipientUid)?.wishNote : undefined

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true)
    setError(null)
    try { await action() } catch (cause) { setError(friendlyError(cause, fallback)) } finally { setBusy(false) }
  }

  const participantRef = doc(services.firestore, ...basePath, 'participants', currentUid)

  function join() {
    return run(() => setDoc(participantRef, { wishNote: wishNote.trim().slice(0, 500), joinedAt: serverTimestamp(), updatedAt: serverTimestamp() }), 'We couldn’t add you. Please try again.')
  }

  async function leave() {
    if (!(await confirm({ title: 'Step out of this exchange?', message: 'You can join again any time before names are drawn.', confirmLabel: 'Step out' }))) return
    await run(() => deleteDoc(participantRef), 'We couldn’t take you out. Please try again.')
  }

  function saveWish() {
    return run(async () => {
      await updateDoc(participantRef, { wishNote: wishNote.trim().slice(0, 500), updatedAt: serverTimestamp() })
      setWishSaved(true)
    }, 'We couldn’t save your hints.')
  }

  async function draw() {
    const count = participants?.length ?? 0
    if (!(await confirm({ title: `Draw names for ${count} people?`, message: 'Everyone is matched right away and nobody else can join afterwards. If someone leaves the club later, their match is passed on automatically.', confirmLabel: 'Draw names' }))) return
    await run(async () => { await callFunction(services, 'drawExchange', { clubId: club.clubId, exchangeId: exchange.id }) }, 'We couldn’t draw names. Please try again.')
  }

  async function remove() {
    if (!(await confirm({ title: `Delete “${exchange.name}”?`, message: drawn ? 'Everyone’s matches will be removed.' : 'Everyone who joined will be removed.', confirmLabel: 'Delete', danger: true }))) return
    await run(() => deleteDoc(doc(services.firestore, ...basePath)), 'We couldn’t delete this exchange.')
  }

  return (
    <article className="list-card exchange-card">
      <div className="list-card-heading">
        <h2><Icon name="gift" size={20} /> {exchange.name}</h2>
        <span className={`status-pill ${drawn ? 'status-chosen' : 'status-suggested'}`}>{drawn ? 'NAMES DRAWN' : 'OPEN TO JOIN'}</span>
      </div>
      <ul className="exchange-facts">
        {exchange.budget && <li><strong>Spending limit:</strong> {exchange.budget}</li>}
        {exchange.exchangeDate && <li><strong>When:</strong> {exchange.exchangeDate}</li>}
        {exchange.notes && <li>{exchange.notes}</li>}
      </ul>

      {drawn && joined && (
        <div className="exchange-match" role="status">
          {recipientUid === null ? <p className="field-help">Opening your match…</p> : recipientUid ? (
            <>
              <p className="eyebrow">YOU’RE BUYING FOR</p>
              <div className="exchange-match-person">
                <Avatar name={recipient?.displayName ?? '?'} photoURL={recipient?.photoURL} size="large" />
                <div>
                  <h3>{recipient?.displayName ?? 'A former member'}</h3>
                  {recipientWish && <p className="exchange-wish">“{recipientWish}”</p>}
                  {recipient && <Link className="button button-soft" to={`/members/${recipient.uid}`}><Icon name="gift" size={16} /> See their gift ideas</Link>}
                </div>
              </div>
              {matchChanged && <p className="info-message"><strong>Your match changed.</strong> Someone left the club after names were drawn, so please buy for {recipient?.displayName ?? 'this person'} instead.</p>}
              <p className="field-help">Shh — keep it a secret!</p>
            </>
          ) : <p className="field-help">There’s nobody left for you to buy for — everyone else has stepped out of this exchange.</p>}
        </div>
      )}
      {drawn && !joined && <p className="field-help">Names have been drawn for this exchange. Catch the next one!</p>}

      {(joined || !drawn) && (
        <div className="exchange-wish-form">
          <label htmlFor={`wish-${exchange.id}`}>Hints for whoever draws your name <span className="optional-label">OPTIONAL</span></label>
          <textarea id={`wish-${exchange.id}`} rows={2} maxLength={500} value={wishNote} onChange={(event) => { setWishNote(event.target.value); setWishSaved(false) }} placeholder="e.g. I love tea, cozy socks, and anything lavender" />
          <div className="button-row">
            {!drawn && !joined && <button className="button button-primary" type="button" disabled={busy} onClick={() => void join()}><Icon name="check" size={16} /> Count me in</button>}
            {joined && <button className="button button-soft" type="button" disabled={busy} onClick={() => void saveWish()}>{wishSaved ? 'Saved' : 'Save my hints'}</button>}
            {!drawn && joined && <button className="text-button" type="button" disabled={busy} onClick={() => void leave()}>Step out</button>}
          </div>
          {!drawn && <p className="field-help">Your <Link className="text-link" to="/profile">profile’s gift ideas</Link> are shown to your match too.</p>}
        </div>
      )}

      <div className="exchange-people">
        <h3>{participants === null ? 'Who’s in' : `Who’s in (${participants.length})`}</h3>
        {participants && participants.length > 0 ? (
          <ul className="chip-list">{participants.map((participant) => <li className="chip" key={participant.uid}>{memberName(members, participant.uid)}</li>)}</ul>
        ) : <p className="field-help">Nobody yet — be the first!</p>}
      </div>

      {canManage && (
        <div className="button-row exchange-admin">
          {!drawn && !locked && <button className="button button-primary" type="button" disabled={busy || (participants?.length ?? 0) < 3} onClick={() => void draw()}><Icon name="sparkles" size={16} /> Draw names</button>}
          {!drawn && locked && <button className="button button-primary" type="button" disabled><Icon name="lock" size={16} /> Draw names</button>}
          <button className="text-button" type="button" disabled={busy} onClick={() => void remove()}><Icon name="trash" size={14} /> Delete</button>
          {!drawn && locked && <span className="field-help"><strong>Coming soon.</strong> Drawing names is part of LitSync Pro, which isn’t open for sign-ups yet. People can still join in the meantime.</span>}
          {!drawn && !locked && (participants?.length ?? 0) < 3 && <span className="field-help">At least 3 people need to join before you can draw names.</span>}
        </div>
      )}
      {error && <p className="auth-error" role="alert">{error}</p>}
    </article>
  )
}
