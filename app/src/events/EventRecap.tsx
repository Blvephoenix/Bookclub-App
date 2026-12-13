import { useId, useState } from 'react'
import { doc, updateDoc } from 'firebase/firestore'
import { friendlyError } from '../lib/club'
import { EVENT_LIMITS, type ClubEvent } from '../lib/events'
import type { FirebaseServices } from '../lib/firebase/client'
import { AiAssist } from '../ui/AiAssist'
import { Icon } from '../ui/Icon'
import { eventRecapPayload } from './payloads'

const MIN_NOTES_LENGTH = 20
const MAX_NOTES_LENGTH = 4000

/** "What happened": everyone can read a saved recap; organizers can write one (with optional AI help). */
export function EventRecap({ services, clubId, event, canManage }: {
  services: FirebaseServices
  clubId: string
  event: ClubEvent
  canManage: boolean
}) {
  const recapId = useId()
  const notesId = useId()
  const [editing, setEditing] = useState(!event.recap)
  const [draft, setDraft] = useState(event.recap ?? '')
  const [notes, setNotes] = useState('')
  const [drafted, setDrafted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const notesReady = notes.trim().length >= MIN_NOTES_LENGTH
  const unchanged = draft.trim() === (event.recap ?? '')

  async function save() {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      await updateDoc(doc(services.firestore, 'clubs', clubId, 'events', event.id), eventRecapPayload(draft))
      setMessage(draft.trim() ? 'Recap saved. Everyone in the club can read it now.' : 'Recap removed.')
      setDrafted(false)
      setEditing(!draft.trim())
    } catch (cause) {
      setError(friendlyError(cause, 'We couldn’t save the recap. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="ev-card" aria-labelledby="recap-heading">
      <div className="ev-card-heading">
        <h2 id="recap-heading">What happened</h2>
        {canManage && event.recap && !editing && (
          <button className="button button-outline" type="button" onClick={() => { setDraft(event.recap ?? ''); setEditing(true); setMessage(null) }}><Icon name="edit" size={17} /> Edit recap</button>
        )}
      </div>

      {event.recap && !editing && <p className="ev-prose">{event.recap}</p>}
      {message && <p className="ev-success" role="status"><Icon name="check" size={16} /> {message}</p>}

      {canManage && editing && (
        <div className="ev-recap-editor">
          <label htmlFor={recapId}>Recap for the club</label>
          <p className="ev-muted" id={`${recapId}-help`}>A few lines about what you talked about, favourite moments, and what’s next. Everyone in the club can read it.</p>
          <textarea id={recapId} rows={7} maxLength={EVENT_LIMITS.recap} value={draft} aria-describedby={`${recapId}-help`}
            onChange={(change) => { setDraft(change.target.value); setMessage(null) }} placeholder="We had a lively chat about…" />
          {drafted && <p className="ev-notice" role="status"><Icon name="sparkles" size={16} /> The AI draft is in the box above. Read it over, change anything you like, then save.</p>}
          {error && <p className="ev-error" role="alert">{error}</p>}
          <div className="ev-actions">
            <button className="button button-primary" type="button" disabled={saving || unchanged} onClick={() => void save()}>{saving ? 'Saving…' : 'Save recap'}</button>
            {event.recap && <button className="button button-outline" type="button" disabled={saving} onClick={() => { setDraft(event.recap ?? ''); setEditing(false); setDrafted(false); setError(null) }}>Cancel</button>}
          </div>

          <div className="ev-recap-ai">
            <h3>Short on time? Let AI write a first draft</h3>
            <label htmlFor={notesId}>Your rough notes</label>
            <textarea id={notesId} rows={4} maxLength={MAX_NOTES_LENGTH} value={notes} aria-describedby={`${notesId}-help`}
              onChange={(change) => setNotes(change.target.value)} placeholder="e.g. 8 of us came. Loved the ending, split on the narrator. Linda’s lemon bars were a hit. Next month: chapters 1–12." />
            <p className="ev-muted" id={`${notesId}-help`}>
              {notesReady ? 'Jot down anything you remember — it doesn’t need to be tidy.' : `Write at least ${MIN_NOTES_LENGTH} characters of notes first.`}
            </p>
            <AiAssist
              services={services}
              clubId={clubId}
              label="Write a recap from my notes"
              againLabel="Write another draft"
              disabled={!notesReady}
              request={() => (notes.trim().length >= MIN_NOTES_LENGTH ? { kind: 'eventRecap', eventId: event.id, notes: notes.trim() } : null)}
              onResult={(result) => {
                const recap = result.recap.trim().slice(0, EVENT_LIMITS.recap)
                if (!recap) return
                setDraft(recap)
                setDrafted(true)
                setMessage(null)
              }}
            />
          </div>
        </div>
      )}
    </section>
  )
}
