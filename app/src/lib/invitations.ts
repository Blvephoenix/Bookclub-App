export function buildInvitationUrl(origin: string, token: string): string {
  const url = new URL('/join', origin)
  url.hash = new URLSearchParams({ invite: token }).toString()
  return url.toString()
}

export function extractInviteToken(value: string): string {
  const candidate = value.trim()
  if (!candidate) return candidate
  try {
    const url = new URL(candidate)
    return url.searchParams.get('invite')
      ?? new URLSearchParams(url.hash.slice(1)).get('invite')
      ?? candidate
  } catch {
    return candidate
  }
}

const PENDING_INVITE_KEY = 'litsync.pendingInvite'

export function readInviteFromLocation(location: { hash: string; search: string } = window.location): string {
  const fromHash = new URLSearchParams(location.hash.slice(1)).get('invite')
  const fromQuery = new URLSearchParams(location.search).get('invite')
  return fromHash ?? fromQuery ?? ''
}

/** Remembers an invitation across sign-in (an emailed sign-in link opens a fresh page). */
export function rememberPendingInvite(token: string) {
  try { if (token) window.localStorage.setItem(PENDING_INVITE_KEY, token) } catch { /* optional */ }
}

export function takePendingInvite(): string {
  try {
    const token = window.localStorage.getItem(PENDING_INVITE_KEY) ?? ''
    window.localStorage.removeItem(PENDING_INVITE_KEY)
    return token
  } catch { return '' }
}
