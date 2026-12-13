import { useEffect, useState } from 'react'

export type LiveSearchState<Result> = {
  results: Result[]
  busy: boolean
  /** true when the last search failed (offline, provider down). */
  failed: boolean
}

/**
 * Type-ahead helper: waits for the person to pause typing, cancels stale
 * requests, and never throws. Pass a stable `search` function.
 *
 *   const { results, busy } = useLiveSearch(query, onlineBookLookup.search)
 */
export function useLiveSearch<Result>(
  query: string,
  search: (query: string, signal: AbortSignal) => Promise<Result[]>,
  options: { minLength?: number; delayMs?: number; enabled?: boolean } = {},
): LiveSearchState<Result> {
  const { minLength = 3, delayMs = 350, enabled = true } = options
  const [state, setState] = useState<LiveSearchState<Result>>({ results: [], busy: false, failed: false })
  const trimmed = query.trim()
  const active = enabled && trimmed.length >= minLength

  useEffect(() => {
    if (!active) {
      setState({ results: [], busy: false, failed: false })
      return
    }
    const controller = new AbortController()
    setState((current) => ({ ...current, busy: true, failed: false }))
    const timer = window.setTimeout(() => {
      search(trimmed, controller.signal)
        .then((results) => { if (!controller.signal.aborted) setState({ results, busy: false, failed: false }) })
        .catch(() => { if (!controller.signal.aborted) setState({ results: [], busy: false, failed: true }) })
    }, delayMs)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [active, delayMs, search, trimmed])

  return state
}
