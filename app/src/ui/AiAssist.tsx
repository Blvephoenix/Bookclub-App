import { useState, type ReactNode } from 'react'
import type { FirebaseServices } from '../lib/firebase/client'
import { runAi, type AiRequest, type AiResultMap } from '../lib/ai'
import { friendlyError } from '../lib/club'
import { Icon } from './Icon'

/**
 * A button that asks the AI helper for something and shows the answer below.
 * Handles loading, errors and the monthly allowance message so each feature
 * only has to describe its request and how to render the result.
 *
 *   <AiAssist services={services} clubId={club.clubId} label="Suggest gift ideas"
 *     request={{ kind: 'giftIdeas', memberUid }} render={(result) => <ul>…</ul>} />
 */
export function AiAssist<Request extends AiRequest>({
  services,
  clubId,
  request,
  label,
  againLabel = 'Try again',
  description,
  disabled,
  render,
  onResult,
}: {
  services: FirebaseServices
  clubId: string
  /** The request, or a function returning it (so it can read current form state). Return null to cancel. */
  request: Request | (() => Request | null)
  label: string
  againLabel?: string
  description?: string
  disabled?: boolean
  render?: (result: AiResultMap[Request['kind']]) => ReactNode
  onResult?: (result: AiResultMap[Request['kind']]) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<AiResultMap[Request['kind']] | null>(null)
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null)

  async function run() {
    const payload = typeof request === 'function' ? request() : request
    if (!payload) return
    setBusy(true)
    setError(null)
    try {
      const response = await runAi(services, clubId, payload)
      setResult(response.result)
      setUsage(response.usage)
      onResult?.(response.result)
    } catch (cause) {
      setError(friendlyError(cause, 'The AI helper is not available right now. Please try again later.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ai-assist">
      <div className="ai-assist-row">
        <button className="button button-ai" type="button" disabled={busy || disabled} onClick={() => void run()}>
          <Icon name="sparkles" size={18} /> {busy ? 'Thinking…' : result ? againLabel : label}
        </button>
        {description && !result && <span className="ai-assist-hint">{description}</span>}
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {result && render && (
        <div className="ai-assist-result" role="status">
          {render(result)}
          <p className="ai-assist-footnote">
            Written by AI — treat it as a starting point.
            {usage && ` ${Math.max(usage.limit - usage.used, 0)} of ${usage.limit} AI requests left this month.`}
          </p>
        </div>
      )}
    </div>
  )
}
