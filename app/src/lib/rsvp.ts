/** Replies to a gathering: clubs/{clubId}/events/{eventId}/rsvps/{uid}. */
export type RsvpStatus = 'going' | 'maybe' | 'no'

export type Rsvp = {
  uid: string
  status: RsvpStatus
  /** What the member is bringing (a dish, snack, drinks…). */
  bringing?: string
}

export const RSVP_STATUSES: readonly RsvpStatus[] = ['going', 'maybe', 'no']
export const RSVP_LABELS: Record<RsvpStatus, string> = { going: 'Going', maybe: 'Maybe', no: 'Can’t make it' }
export const BRINGING_MAX_LENGTH = 120

export function rsvpFromData(uid: string, data: Record<string, unknown> | undefined): Rsvp | null {
  if (!data) return null
  const status = data.status
  if (status !== 'going' && status !== 'maybe' && status !== 'no') return null
  const bringing = typeof data.bringing === 'string' ? cleanBringing(data.bringing) : ''
  return { uid, status, ...(bringing && status !== 'no' ? { bringing } : {}) }
}

/** One tidy line, at most 120 characters. */
export function cleanBringing(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, BRINGING_MAX_LENGTH).trim()
}

/**
 * The fields to store for a reply (the caller adds `updatedAt`). `bringing` is
 * left out when it is empty or the member is not coming, so the stored
 * document never holds an empty string.
 */
export function rsvpFields(status: RsvpStatus, bringing = ''): { status: RsvpStatus; bringing?: string } {
  const item = status === 'no' ? '' : cleanBringing(bringing)
  return { status, ...(item ? { bringing: item } : {}) }
}

export type RsvpPerson<Member> = { member: Member; bringing?: string }
export type RsvpGroups<Member> = {
  going: Array<RsvpPerson<Member>>
  maybe: Array<RsvpPerson<Member>>
  no: Array<RsvpPerson<Member>>
  /** Active members who have not answered yet. */
  waiting: Member[]
}

/**
 * Sorts replies into going / maybe / can't make it, in the order the members
 * are given (the club list is already sorted by name). Replies from people who
 * are no longer active members are left out.
 */
export function groupRsvps<Member extends { uid: string }>(rsvps: readonly Rsvp[], members: readonly Member[]): RsvpGroups<Member> {
  const byUid = new Map(rsvps.map((rsvp) => [rsvp.uid, rsvp]))
  const groups: RsvpGroups<Member> = { going: [], maybe: [], no: [], waiting: [] }
  for (const member of members) {
    const rsvp = byUid.get(member.uid)
    if (!rsvp) groups.waiting.push(member)
    else groups[rsvp.status].push({ member, ...(rsvp.bringing ? { bringing: rsvp.bringing } : {}) })
  }
  return groups
}

export type RsvpCounts = Record<RsvpStatus, number>

export function countRsvps(rsvps: readonly Rsvp[], activeUids?: ReadonlySet<string>): RsvpCounts {
  const counts: RsvpCounts = { going: 0, maybe: 0, no: 0 }
  for (const rsvp of rsvps) {
    if (activeUids && !activeUids.has(rsvp.uid)) continue
    counts[rsvp.status] += 1
  }
  return counts
}

/** "5 going · 2 maybe" — empty groups are left out; "No replies yet" when nobody answered. */
export function rsvpSummary(counts: RsvpCounts): string {
  const parts = [
    counts.going ? `${counts.going} going` : '',
    counts.maybe ? `${counts.maybe} maybe` : '',
    counts.no ? `${counts.no} can’t make it` : '',
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'No replies yet'
}

/** How the member's own reply reads on a card, e.g. "You’re going". */
export function myRsvpLabel(status: RsvpStatus): string {
  return status === 'going' ? 'You’re going' : status === 'maybe' ? 'You said maybe' : 'You can’t make it'
}
