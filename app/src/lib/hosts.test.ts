import { describe, expect, it } from 'vitest'
import { hostRotation, hostSuggestionHint, lastHostedByMember, suggestNextHost, type HostingEvent } from './hosts'

const members = [
  { uid: 'linda', displayName: 'Linda' },
  { uid: 'bob', displayName: 'Bob' },
  { uid: 'carol', displayName: 'Carol' },
]
const day = (iso: string) => new Date(`${iso}T18:00:00.000Z`)
const hosted = (id: string, hostUid: string | undefined, iso: string, status: HostingEvent['status'] = 'scheduled'): HostingEvent => ({ id, hostUid, startsAt: day(iso), status })

describe('suggestNextHost', () => {
  it('returns null when there are no active members', () => {
    expect(suggestNextHost([hosted('1', 'linda', '2026-01-10')], [])).toBeNull()
  })

  it('suggests members who have never hosted first, by name', () => {
    expect(suggestNextHost([], members)?.uid).toBe('bob')
    const suggestion = suggestNextHost([hosted('1', 'bob', '2026-01-10')], members)
    expect(suggestion).toEqual({ uid: 'carol', displayName: 'Carol', lastHostedAt: null })
  })

  it('suggests whoever hosted longest ago once everyone has hosted', () => {
    const events = [
      hosted('1', 'linda', '2026-01-10'),
      hosted('2', 'bob', '2026-02-10'),
      hosted('3', 'carol', '2026-03-10'),
      hosted('4', 'bob', '2026-04-10'),
    ]
    expect(suggestNextHost(events, members)).toEqual({ uid: 'linda', displayName: 'Linda', lastHostedAt: day('2026-01-10') })
  })

  it('uses each member’s most recent turn, in any event order', () => {
    const events = [
      hosted('4', 'linda', '2026-04-10'),
      hosted('1', 'linda', '2026-01-10'),
      hosted('3', 'carol', '2026-03-10'),
      hosted('2', 'bob', '2026-02-10'),
    ]
    expect(suggestNextHost(events, members)?.uid).toBe('bob')
  })

  it('counts planned future gatherings as a turn', () => {
    const events = [
      hosted('1', 'linda', '2026-01-10'),
      hosted('2', 'bob', '2026-02-10'),
      hosted('3', 'carol', '2026-03-10'),
      hosted('9', 'linda', '2030-01-10'),
    ]
    expect(suggestNextHost(events, members)?.uid).toBe('bob')
  })

  it('ignores cancelled gatherings and gatherings without a host', () => {
    const events = [
      hosted('1', 'bob', '2026-01-10', 'cancelled'),
      hosted('2', undefined, '2026-02-10'),
      hosted('3', 'carol', '2026-03-10'),
      hosted('4', 'linda', '2026-04-10'),
    ]
    expect(suggestNextHost(events, members)).toEqual({ uid: 'bob', displayName: 'Bob', lastHostedAt: null })
  })

  it('ignores hosts who are no longer active members', () => {
    const events = [hosted('1', 'former', '2020-01-10'), hosted('2', 'bob', '2026-02-10'), hosted('3', 'carol', '2026-03-10'), hosted('4', 'linda', '2026-04-10')]
    expect(suggestNextHost(events, members)?.uid).toBe('bob')
  })

  it('breaks ties by name, ignoring case', () => {
    const tied = [{ uid: 'z', displayName: 'zoe' }, { uid: 'a', displayName: 'Abe' }, { uid: 'm', displayName: 'Mia' }]
    const events = tied.map((member, index) => hosted(String(index), member.uid, '2026-05-05'))
    expect(hostRotation(events, tied).map((entry) => entry.displayName)).toEqual(['Abe', 'Mia', 'zoe'])
  })

  it('can leave out the gathering being edited', () => {
    const events = [hosted('1', 'bob', '2026-01-10'), hosted('2', 'carol', '2026-02-10'), hosted('3', 'linda', '2026-03-10')]
    expect(suggestNextHost(events, members)?.uid).toBe('bob')
    expect(suggestNextHost(events, members, { excludeEventId: '3' })).toEqual({ uid: 'linda', displayName: 'Linda', lastHostedAt: null })
  })
})

describe('hostRotation', () => {
  it('orders everyone by whose turn it is', () => {
    const events = [hosted('1', 'linda', '2026-03-10'), hosted('2', 'carol', '2026-01-10')]
    expect(hostRotation(events, members).map((entry) => entry.uid)).toEqual(['bob', 'carol', 'linda'])
  })
})

describe('lastHostedByMember', () => {
  it('maps each host to their latest date', () => {
    const latest = lastHostedByMember([hosted('1', 'bob', '2026-01-10'), hosted('2', 'bob', '2026-06-10')])
    expect(latest.get('bob')).toEqual(day('2026-06-10'))
    expect(latest.has('linda')).toBe(false)
  })
})

describe('hostSuggestionHint', () => {
  it('explains the suggestion without gendered pronouns', () => {
    expect(hostSuggestionHint({ uid: 'l', displayName: 'Linda', lastHostedAt: day('2026-01-10') }))
      .toBe('Suggested: Linda — it’s been the longest since they hosted')
    expect(hostSuggestionHint({ uid: 'l', displayName: 'Linda', lastHostedAt: null }))
      .toBe('Suggested: Linda — they haven’t hosted yet')
    expect(hostSuggestionHint(null)).toBe('')
  })
})
