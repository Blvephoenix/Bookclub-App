import { useId, useState, type FormEvent } from 'react'
import { canManageClub, friendlyError, memberName, useClubMembers, type ClubContext, type ClubMember } from '../lib/club'
import type { FirebaseServices } from '../lib/firebase/client'
import { LinkedText } from '../events/LinkedText'
import { Avatar } from '../ui/Avatar'
import { useConfirm } from '../ui/confirm'
import { Icon } from '../ui/Icon'
import { COMMENT_MAX, editComment, postComment, removeComment, useComments, type ClubComment, type CommentTarget } from './data'
import './comments.css'

function whenText(date: Date): string {
  const sameYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleString('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }), hour: 'numeric', minute: '2-digit' })
}

function CommentForm({ label, placeholder, spoilers, initial, submitLabel, onSubmit, onCancel }: {
  label: string
  placeholder: string
  /** Offer the "contains spoilers" box (books only). */
  spoilers: boolean
  initial?: ClubComment
  submitLabel: string
  onSubmit: (text: string, spoiler: boolean) => Promise<void>
  onCancel?: () => void
}) {
  const id = useId()
  const [text, setText] = useState(initial?.text ?? '')
  const [spoiler, setSpoiler] = useState(initial?.spoiler ?? false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!text.trim()) return
    setError(null)
    if (!initial) {
      // A new comment shows up right away, so free the box right away too: anything
      // typed next must not be lost when saving finishes. Bring the words back if it fails.
      setText('')
      setSpoiler(false)
      try {
        await onSubmit(text, spoiler)
      } catch (cause) {
        setText((current) => current || text)
        setError(friendlyError(cause, 'We couldn’t post your comment. Please try again.'))
      }
      return
    }
    setSaving(true)
    try {
      await onSubmit(text, spoiler)
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t save your comment. Please try again.'))
      setSaving(false)
    }
  }

  return (
    <form className="cm-form" onSubmit={(event) => void submit(event)}>
      <label className="visually-hidden" htmlFor={id}>{label}</label>
      <textarea id={id} rows={2} maxLength={COMMENT_MAX} value={text} placeholder={placeholder} autoFocus={Boolean(initial)} onChange={(event) => setText(event.target.value)} />
      {text.length > COMMENT_MAX - 200 && <p className="cm-quiet">{COMMENT_MAX - text.length} characters left</p>}
      <div className="cm-form-row">
        {spoilers && (
          <label className="cm-check"><input type="checkbox" checked={spoiler} onChange={(event) => setSpoiler(event.target.checked)} /> <span>Contains spoilers</span></label>
        )}
        {onCancel && <button className="button button-outline" type="button" disabled={saving} onClick={onCancel}>Cancel</button>}
        <button className="button button-primary" type="submit" disabled={saving || !text.trim()}>{saving ? 'Saving…' : submitLabel}</button>
      </div>
      {error && <p className="cm-error" role="alert">{error}</p>}
    </form>
  )
}

function CommentItem({ services, club, currentUid, members, comment, spoilers }: { services: FirebaseServices; club: ClubContext; currentUid: string; members: ClubMember[] | null; comment: ClubComment; spoilers: boolean }) {
  const confirm = useConfirm()
  const [editing, setEditing] = useState(false)
  const [shown, setShown] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mine = comment.uid === currentUid
  const author = members?.find((member) => member.uid === comment.uid)
  const name = members === null ? '…' : memberName(members, comment.uid)
  const hidden = comment.spoiler && !mine && !shown

  async function remove() {
    if (!(await confirm({ title: mine ? 'Delete your comment?' : `Remove ${name}’s comment?`, message: 'It will be gone for everyone.', confirmLabel: mine ? 'Delete' : 'Remove', danger: true }))) return
    try {
      await removeComment(services, club.clubId, comment.id)
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t remove that comment. Please try again.'))
    }
  }

  return (
    <li className="cm-item">
      <Avatar name={name} photoURL={author?.photoURL} size="small" />
      <div className="cm-body">
        <p className="cm-meta"><strong>{name}</strong> <span>{whenText(comment.createdAt)}{comment.edited ? ' · edited' : ''}</span>{comment.spoiler && <span className="chip chip-lilac">Spoilers</span>}</p>
        {editing ? (
          <CommentForm label="Edit your comment" placeholder="" spoilers={spoilers} initial={comment} submitLabel="Save" onCancel={() => setEditing(false)}
            onSubmit={async (text, spoiler) => { await editComment(services, club.clubId, comment.id, text, spoiler); setEditing(false) }} />
        ) : hidden ? (
          <button className="cm-reveal" type="button" onClick={() => setShown(true)}>Hidden because it gives away part of the story. <span>Show it</span></button>
        ) : <p className="cm-text"><LinkedText text={comment.text} /></p>}
        {!editing && (mine || canManageClub(club)) && (
          <p className="cm-actions">
            {mine && <button type="button" onClick={() => setEditing(true)}>Edit<span className="visually-hidden"> your comment</span></button>}
            <button type="button" onClick={() => void remove()}>{mine ? 'Delete' : 'Remove'}<span className="visually-hidden"> {mine ? 'your' : `${name}’s`} comment</span></button>
          </p>
        )}
        {error && <p className="cm-error" role="alert">{error}</p>}
      </div>
    </li>
  )
}

/** A simple conversation under a gathering or a book. */
export function CommentThread({ services, club, currentUid, target, title, placeholder }: {
  services: FirebaseServices
  club: ClubContext
  currentUid: string
  target: CommentTarget
  title: string
  placeholder: string
}) {
  const headingId = useId()
  const members = useClubMembers(services, club.clubId)
  const { comments, failed } = useComments(services, club.clubId, target)
  const spoilers = target.startsWith('books/')
  return (
    <section className="list-card cm-thread" id="comments" aria-labelledby={headingId}>
      <h2 id={headingId}><Icon name="message" size={20} /> {title}{comments && comments.length > 0 && <span className="cm-count">{comments.length}</span>}</h2>
      {comments === null ? <p className="cm-quiet" role="status">Loading comments…</p>
        : failed ? <p className="cm-error" role="alert">We couldn’t load the comments. Check your internet and try again.</p>
          : comments.length === 0 ? <p className="cm-quiet">Nobody has written anything yet. Start the conversation!</p> : (
            <ul className="cm-list">
              {comments.map((comment) => <CommentItem key={comment.id} services={services} club={club} currentUid={currentUid} members={members} comment={comment} spoilers={spoilers} />)}
            </ul>
          )}
      <CommentForm key={target} label="Write a comment" placeholder={placeholder} spoilers={spoilers} submitLabel="Post"
        onSubmit={async (text, spoiler) => { await postComment(services, club.clubId, target, currentUid, text, spoiler) }} />
    </section>
  )
}
