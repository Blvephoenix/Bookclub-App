import { useId, useState, type FormEvent } from 'react'
import { BRINGING_MAX_LENGTH, RSVP_LABELS } from '../lib/rsvp'
import { Icon } from '../ui/Icon'
import { RsvpButtons } from './RsvpButtons'
import type { RsvpControl } from './useRsvp'

/** Optional one-line "I'm bringing…" sign-up, saved with the member's reply. */
function BringingField({ saved, onSave }: { saved: string; onSave: (text: string) => Promise<boolean> }) {
  const inputId = useId()
  const [text, setText] = useState(saved)
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const changed = text.trim() !== saved

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setState('saving')
    setState((await onSave(text)) ? 'saved' : 'idle')
  }

  return (
    <form className="ev-bringing" onSubmit={(event) => void submit(event)}>
      <label htmlFor={inputId}>I’m bringing… <span className="ev-optional">(optional)</span></label>
      <div className="ev-bringing-row">
        <input id={inputId} type="text" maxLength={BRINGING_MAX_LENGTH} value={text} placeholder="e.g. lemon bars, a pot of tea" autoComplete="off"
          onChange={(event) => { setText(event.target.value); setState('idle') }} />
        <button className="button button-soft" type="submit" disabled={state === 'saving' || !changed}>{state === 'saving' ? 'Saving…' : 'Save'}</button>
      </div>
      <p className="ev-muted" role="status">
        {state === 'saved' && !changed ? <><Icon name="check" size={16} /> Saved. Everyone can see it under “Who’s coming”.</> : 'A dish, a snack, drinks — whatever you like. Everyone in the club can see it.'}
      </p>
    </form>
  )
}

/** "Will you be there?" card: the three reply buttons and the bring-a-dish field. */
export function RsvpSection({ rsvp, started }: { rsvp: RsvpControl; started: boolean }) {
  const mine = rsvp.mine

  if (started) {
    return (
      <section className="ev-card" aria-labelledby="rsvp-heading">
        <h2 id="rsvp-heading">Your reply</h2>
        <p className="ev-muted">
          {rsvp.rsvps === null ? 'Loading…' : mine ? `You replied “${RSVP_LABELS[mine.status]}”. ` : 'You didn’t reply to this one. '}
          {rsvp.rsvps !== null && 'Replies closed when the gathering started.'}
        </p>
        {rsvp.error && <p className="ev-error" role="alert">{rsvp.error}</p>}
      </section>
    )
  }

  return (
    <section className="ev-card" aria-labelledby="rsvp-heading">
      <h2 id="rsvp-heading">Will you be there?</h2>
      <p className="ev-muted">Let the host know. You can change your reply any time before the gathering.</p>
      <RsvpButtons label="Will you be there?" value={mine?.status ?? null} disabled={rsvp.rsvps === null} onChange={(status) => void rsvp.choose(status)} />
      <p className="ev-muted ev-rsvp-status" role="status">
        {rsvp.rsvps === null ? 'Loading your reply…' : rsvp.saving ? 'Saving your reply…' : mine ? <><Icon name="check" size={16} /> Your reply is saved: {RSVP_LABELS[mine.status]}.</> : 'You haven’t replied yet.'}
      </p>
      {rsvp.error && <p className="ev-error" role="alert">{rsvp.error}</p>}
      {mine && mine.status !== 'no' && <BringingField key={mine.bringing ?? ''} saved={mine.bringing ?? ''} onSave={rsvp.saveBringing} />}
    </section>
  )
}
