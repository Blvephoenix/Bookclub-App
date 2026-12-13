import { describe, expect, it } from 'vitest'
import { cleanBringing, countRsvps, groupRsvps, myRsvpLabel, rsvpFields, rsvpFromData, rsvpSummary, type Rsvp } from './rsvp'

const members = [
  { uid: 'a', displayName: 'Ann' },
  { uid: 'b', displayName: 'Bea' },
  { uid: 'c', displayName: 'Cal' },
  { uid: 'd', displayName: 'Dot' },
]

describe('rsvpFromData', () => {
  it('reads a valid reply', () => {
    expect(rsvpFromData('a', { status: 'going', bringing: ' lemon   bars ' })).toEqual({ uid: 'a', status: 'going', bringing: 'lemon bars' })
    expect(rsvpFromData('a', { status: 'maybe' })).toEqual({ uid: 'a', status: 'maybe' })
  })
  it('ignores a dish on a "can’t make it" reply', () => {
    expect(rsvpFromData('a', { status: 'no', bringing: 'pie' })).toEqual({ uid: 'a', status: 'no' })
  })
  it('rejects missing or unknown data', () => {
    expect(rsvpFromData('a', undefined)).toBeNull()
    expect(rsvpFromData('a', { status: 'yes' })).toBeNull()
    expect(rsvpFromData('a', { status: 'going', bringing: 42 })).toEqual({ uid: 'a', status: 'going' })
  })
})

describe('rsvpFields', () => {
  it('omits bringing when empty', () => {
    expect(rsvpFields('going', '   ')).toEqual({ status: 'going' })
    expect(Object.keys(rsvpFields('going'))).toEqual(['status'])
  })
  it('keeps a tidy bringing line for going and maybe', () => {
    expect(rsvpFields('going', '  lemon\n bars ')).toEqual({ status: 'going', bringing: 'lemon bars' })
    expect(rsvpFields('maybe', 'tea')).toEqual({ status: 'maybe', bringing: 'tea' })
  })
  it('drops bringing when the member cannot come', () => {
    expect(rsvpFields('no', 'lemon bars')).toEqual({ status: 'no' })
  })
  it('limits the line to 120 characters', () => {
    expect(rsvpFields('going', 'x'.repeat(200)).bringing).toHaveLength(120)
    expect(cleanBringing(`${'x'.repeat(119)} y`)).toBe('x'.repeat(119))
  })
})

describe('groupRsvps', () => {
  const rsvps: Rsvp[] = [
    { uid: 'c', status: 'going', bringing: 'lemon bars' },
    { uid: 'a', status: 'going' },
    { uid: 'b', status: 'no' },
    { uid: 'gone', status: 'going' },
  ]
  it('groups members by reply, keeps member order and lists who has not replied', () => {
    const groups = groupRsvps(rsvps, members)
    expect(groups.going).toEqual([{ member: members[0] }, { member: members[2], bringing: 'lemon bars' }])
    expect(groups.maybe).toEqual([])
    expect(groups.no).toEqual([{ member: members[1] }])
    expect(groups.waiting).toEqual([members[3]])
  })
  it('lists everyone as waiting when there are no replies', () => {
    expect(groupRsvps([], members).waiting).toHaveLength(4)
  })
})

describe('counts and labels', () => {
  const rsvps: Rsvp[] = [
    { uid: 'a', status: 'going' }, { uid: 'b', status: 'going' }, { uid: 'c', status: 'maybe' }, { uid: 'gone', status: 'no' },
  ]
  it('counts replies, optionally only for active members', () => {
    expect(countRsvps(rsvps)).toEqual({ going: 2, maybe: 1, no: 1 })
    expect(countRsvps(rsvps, new Set(['a', 'b', 'c']))).toEqual({ going: 2, maybe: 1, no: 0 })
  })
  it('summarises counts in plain words', () => {
    expect(rsvpSummary({ going: 5, maybe: 2, no: 0 })).toBe('5 going · 2 maybe')
    expect(rsvpSummary({ going: 1, maybe: 0, no: 3 })).toBe('1 going · 3 can’t make it')
    expect(rsvpSummary({ going: 0, maybe: 0, no: 0 })).toBe('No replies yet')
  })
  it('describes the member’s own reply', () => {
    expect(myRsvpLabel('going')).toBe('You’re going')
    expect(myRsvpLabel('maybe')).toBe('You said maybe')
    expect(myRsvpLabel('no')).toBe('You can’t make it')
  })
})
