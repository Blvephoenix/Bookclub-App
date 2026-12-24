import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

const RELOAD_KEY = 'litsync.reloadedForUpdate'
const RELOAD_PAUSE_MS = 20_000

/** True when the page may reload itself to pick up a new version (at most once every few seconds). */
export function claimReload(storage: Pick<Storage, 'getItem' | 'setItem'>, now = Date.now()): boolean {
  const last = Number(storage.getItem(RELOAD_KEY) ?? 0)
  if (Number.isFinite(last) && now - last < RELOAD_PAUSE_MS) return false
  storage.setItem(RELOAD_KEY, String(now))
  return true
}

/**
 * Like React's `lazy`, but survives app updates. Publishing a new version
 * removes the previous version's files, so a tab opened before the update can
 * fail to load a page it hasn't visited yet. Reloading fetches the new version.
 * If that doesn't help, the error reaches the ErrorBoundary.
 */
// oxlint-disable-next-line no-explicit-any -- the same constraint React's own `lazy` uses
export function lazyPage<Page extends ComponentType<any>>(load: () => Promise<{ default: Page }>): LazyExoticComponent<Page> {
  return lazy(async () => {
    try {
      return await load()
    } catch (cause) {
      let mayReload = false
      try { mayReload = claimReload(window.sessionStorage) } catch { /* storage is off: show the error page instead */ }
      if (!mayReload) throw cause
      window.location.reload()
      // Keep showing "Loading…" until the reload takes over.
      return await new Promise<never>(() => {})
    }
  })
}
