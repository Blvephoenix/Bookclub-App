import { useId, useState, type FormEvent } from 'react'
import { canManageClub, friendlyError, memberName, type ClubContext, type ClubMember } from '../lib/club'
import type { FirebaseServices } from '../lib/firebase/client'
import { useConfirm } from '../ui/confirm'
import { Icon } from '../ui/Icon'
import { addGiftNote, GIFT_NOTE_MAX, removeGiftNote, updateGiftNote, useGiftNotes, type GiftNote } from './data'
import './gifts.css'

/**
 * Who is giving what, on someone's page. Everyone in the club can see and add
 * to it except the person it is about, so two people don't buy the same thing.
 */
export function GiftPlans({ services, club, currentUid, person, members }: { services: FirebaseServices; club: ClubContext; currentUid: string; person: ClubMember; members: ClubMember[] }) {
  const headingId = useId()
  const formId = useId()
  const confirm = useConfirm()
  const { notes, failed } = useGiftNotes(services, club.clubId, person.uid, person.uid !== currentUid)
  const [text, setText] = useState('')
  const [getting, setGetting] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const firstName = person.displayName.split(' ')[0]
  const who = (uid: string) => (uid === currentUid ? 'You' : memberName(members, uid))

  const current = (notes ?? []).filter((note) => !note.given)
  const given = (notes ?? []).filter((note) => note.given).reverse()
  const takenBy = (item: string) => current.find((note) => note.getting && note.item?.toLowerCase() === item.toLowerCase())
  const givenAs = (item: string) => given.find((note) => note.item?.toLowerCase() === item.toLowerCase())
  const monthOf = (note: GiftNote) => note.createdAt.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
  // Wish-list claims are shown next to the wish itself, unless it has since been taken off the list.
  const listed = current.filter((note) => !(note.getting && note.item && person.wishlist.some((item) => item.toLowerCase() === note.item!.toLowerCase())))

  async function run(action: () => Promise<unknown>, fallback: string) {
    setBusy(true)
    setError(null)
    try { await action() } catch (cause) { setError(friendlyError(cause, fallback)) } finally { setBusy(false) }
  }
  const claim = (item: string) => run(() => addGiftNote(services, club.clubId, person.uid, currentUid, { text: item, getting: true, item }), 'We couldn’t save that. Please try again.')
  const markGiven = (note: GiftNote) => run(() => updateGiftNote(services, club.clubId, person.uid, note.id, { given: true }), 'We couldn’t save that. Please try again.')
  async function remove(note: GiftNote) {
    if (note.uid !== currentUid && !(await confirm({ title: `Remove ${who(note.uid)}’s note?`, message: 'It will be gone for everyone.', confirmLabel: 'Remove', danger: true }))) return
    await run(() => removeGiftNote(services, club.clubId, person.uid, note.id), 'We couldn’t remove that. Please try again.')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!text.trim()) return
    await run(async () => {
      await addGiftNote(services, club.clubId, person.uid, currentUid, { text, getting })
      setText('')
    }, 'We couldn’t save that. Please try again.')
  }

  const actions = (note: GiftNote) => (note.uid === currentUid || canManageClub(club)) && (
    <span className="gp-actions">
      {note.uid === currentUid && note.getting && !note.given && <button type="button" disabled={busy} onClick={() => void markGiven(note)}>Given<span className="visually-hidden">: {note.text}</span></button>}
      <button type="button" disabled={busy} onClick={() => void remove(note)}>{note.uid === currentUid && note.getting && !note.given ? 'Never mind' : 'Remove'}<span className="visually-hidden">: {note.text}</span></button>
    </span>
  )

  return (
    <section className="list-card gp" aria-labelledby={headingId}>
      <h2 id={headingId}><Icon name="lock" size={20} /> Gift plans</h2>
      <p className="gp-secret"><strong>{firstName} can’t see this.</strong> Everyone else in the club can, so you don’t double up.</p>
      {notes === null ? <p className="field-help" role="status">Loading…</p> : failed ? <p className="auth-error" role="alert">We couldn’t load the gift plans. Check your internet and try again.</p> : (
        <>
          {person.wishlist.length > 0 && (
            <>
              <h3>From {firstName}’s wish list</h3>
              <ul className="gp-list">
                {person.wishlist.map((item) => {
                  const note = takenBy(item)
                  const past = note ? undefined : givenAs(item)
                  return (
                    <li key={item} className={note || past ? 'is-taken' : ''}>
                      <span className="gp-text"><strong>{item}</strong>{note && <small><Icon name="check" size={14} /> {note.uid === currentUid ? 'You’re getting this' : `${who(note.uid)} is getting this`}</small>}{past && <small><Icon name="gift" size={14} /> {past.uid === currentUid ? 'You' : who(past.uid)} gave this, {monthOf(past)}</small>}</span>
                      {note ? actions(note) : !past && <button className="button button-soft" type="button" disabled={busy} onClick={() => void claim(item)}>I’ll get this<span className="visually-hidden">: {item}</span></button>}
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          {listed.length > 0 && (
            <>
              <h3>{person.wishlist.length > 0 ? 'Other plans and ideas' : 'Plans and ideas'}</h3>
              <ul className="gp-list">
                {listed.map((note) => (
                  <li key={note.id} className={note.getting ? 'is-taken' : ''}>
                    <span className="gp-text"><strong>{note.text}</strong><small>{note.getting ? <><Icon name="check" size={14} /> {note.uid === currentUid ? 'You’re getting this' : `${who(note.uid)} is getting this`}</> : `Idea from ${note.uid === currentUid ? 'you' : who(note.uid)}`}</small></span>
                    {actions(note)}
                  </li>
                ))}
              </ul>
            </>
          )}
          {given.length > 0 && (
            <details className="gp-given">
              <summary>Already given ({given.length})</summary>
              <ul className="gp-list">
                {given.map((note) => (
                  <li key={note.id}><span className="gp-text"><strong>{note.text}</strong><small>From {note.uid === currentUid ? 'you' : who(note.uid)}, {monthOf(note)}</small></span>{actions(note)}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      <form className="gp-form" onSubmit={(event) => void submit(event)}>
        <label htmlFor={`${formId}-text`}>Add a plan or an idea</label>
        <input id={`${formId}-text`} maxLength={GIFT_NOTE_MAX} value={text} onChange={(event) => setText(event.target.value)} placeholder="e.g. A gift card for the garden center" />
        <div className="gp-choice" role="radiogroup" aria-label="What kind of note is this?">
          <label><input type="radio" name={`${formId}-kind`} checked={getting} onChange={() => setGetting(true)} /> I’ve got this</label>
          <label><input type="radio" name={`${formId}-kind`} checked={!getting} onChange={() => setGetting(false)} /> Just an idea</label>
          <button className="button button-primary" type="submit" disabled={busy || !text.trim()}>Add</button>
        </div>
        <p className="field-help">Drew {firstName} in a Secret Santa? Your name shows here, so keep that one to yourself.</p>
      </form>
      {error && <p className="auth-error" role="alert">{error}</p>}
    </section>
  )
}
