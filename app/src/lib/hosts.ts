/** Host rotation: who should host the next gathering? */
export type HostingEvent = {
  id?: string
  hostUid?: string
  startsAt: Date
  status?: 'scheduled' | 'cancelled'
}

export type HostCandidate = { uid: string; displayName: string }

export type HostSuggestion = {
  uid: string
  displayName: string
  /** The most recent gathering (past or planned) this member hosts; null if they never have. */
  lastHostedAt: Date | null
}

/**
 * For each member, the date of the latest gathering they host. Cancelled
 * gatherings do not count. Planned (future) gatherings do count, so someone
 * already lined up to host is not suggested again straight away.
 */
export function lastHostedByMember(events: readonly HostingEvent[], excludeEventId?: string): Map<string, Date> {
  const latest = new Map<string, Date>()
  for (const event of events) {
    if (!event.hostUid || event.status === 'cancelled') continue
    if (excludeEventId && event.id === excludeEventId) continue
    const previous = latest.get(event.hostUid)
    if (!previous || event.startsAt.getTime() > previous.getTime()) latest.set(event.hostUid, event.startsAt)
  }
  return latest
}

/**
 * Active members ordered by whose turn it is: people who have never hosted
 * first, then whoever hosted longest ago. Ties are settled by name.
 */
export function hostRotation(
  events: readonly HostingEvent[],
  members: readonly HostCandidate[],
  options: { excludeEventId?: string } = {},
): HostSuggestion[] {
  const latest = lastHostedByMember(events, options.excludeEventId)
  return members
    .map((member) => ({ uid: member.uid, displayName: member.displayName, lastHostedAt: latest.get(member.uid) ?? null }))
    .sort((left, right) => {
      const leftTime = left.lastHostedAt ? left.lastHostedAt.getTime() : Number.NEGATIVE_INFINITY
      const rightTime = right.lastHostedAt ? right.lastHostedAt.getTime() : Number.NEGATIVE_INFINITY
      if (leftTime !== rightTime) return leftTime < rightTime ? -1 : 1
      return left.displayName.localeCompare(right.displayName, 'en', { sensitivity: 'base' }) || left.uid.localeCompare(right.uid)
    })
}

/** The member who has gone longest without hosting, or null when the club has no active members. */
export function suggestNextHost(
  events: readonly HostingEvent[],
  members: readonly HostCandidate[],
  options: { excludeEventId?: string } = {},
): HostSuggestion | null {
  return hostRotation(events, members, options)[0] ?? null
}

/** The hint shown under the Host field. */
export function hostSuggestionHint(suggestion: HostSuggestion | null): string {
  if (!suggestion) return ''
  return suggestion.lastHostedAt
    ? `Suggested: ${suggestion.displayName} — it’s been the longest since they hosted`
    : `Suggested: ${suggestion.displayName} — they haven’t hosted yet`
}
