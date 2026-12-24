import { useState } from 'react'
import { Icon } from './Icon'

/** Shows a freshly made invitation link with copy and share buttons. */
export function InviteLinkPanel({ label, url, shareTitle, shareText }: { label: string; url: string; shareTitle: string; shareText: string }) {
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setError(null)
    } catch {
      setError('Copying didn’t work in this browser. Press and hold the link to copy it.')
    }
  }

  async function share() {
    try {
      await navigator.share({ title: shareTitle, text: shareText, url })
    } catch { /* the person closed the share sheet */ }
  }

  return (
    <div className="invite-link-panel" role="status">
      <label htmlFor="new-invite-link">{label}</label>
      <input id="new-invite-link" readOnly value={url} onFocus={(event) => event.currentTarget.select()} />
      <div className="button-row">
        <button className="button button-soft" type="button" onClick={() => void copy()}><Icon name={copied ? 'check' : 'copy'} size={16} /> {copied ? 'Copied!' : 'Copy link'}</button>
        {canShare && <button className="button button-soft" type="button" onClick={() => void share()}><Icon name="share" size={16} /> Share…</button>}
      </div>
      <p className="field-help">Copy it now — to keep your club private, we can’t show this link again. You can always make a new one.</p>
      {error && <p className="auth-error" role="alert">{error}</p>}
    </div>
  )
}
