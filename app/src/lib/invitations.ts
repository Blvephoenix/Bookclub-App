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
