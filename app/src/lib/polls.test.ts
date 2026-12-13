import { describe, expect, it } from 'vitest'
import { describeLeader, normalizePollDraft, pickWinner, sortPolls, tallyPoll, totalVotes, type Poll } from './polls'

const votes = (...bookIds: string[]) => bookIds.map((bookId, index) => ({ uid: `u${index}`, bookId }))

describe('tallyPoll', () => {
  it('counts votes in the poll order and marks the leader', () => {
    const rows = tallyPoll(['a', 'b', 'c'], votes('b', 'b', 'a'))
    expect(rows).toEqual([
      { bookId: 'a', votes: 1, percent: 33, leading: false },
      { bookId: 'b', votes: 2, percent: 67, leading: true },
      { bookId: 'c', votes: 0, percent: 0, leading: false },
    ])
    expect(totalVotes(rows)).toBe(3)
  })

  it('ignores votes for books that are not in the poll', () => {
    const rows = tallyPoll(['a', 'b'], votes('z', 'a'))
    expect(rows.map((row) => row.votes)).toEqual([1, 0])
    expect(rows[0].percent).toBe(100)
  })

  it('has no leader when nobody has voted', () => {
    expect(tallyPoll(['a', 'b'], []).some((row) => row.leading)).toBe(false)
  })

  it('marks every tied book as leading', () => {
    expect(tallyPoll(['a', 'b'], votes('a', 'b')).map((row) => row.leading)).toEqual([true, true])
  })
})

describe('pickWinner', () => {
  it('returns the most voted book', () => {
    expect(pickWinner(['a', 'b'], votes('b', 'b', 'a'))).toBe('b')
  })

  it('breaks ties by title, then poll order', () => {
    expect(pickWinner(['a', 'b'], votes('a', 'b'), { a: 'Zebra', b: 'Apple' })).toBe('b')
    expect(pickWinner(['a', 'b'], votes('a', 'b'))).toBe('a')
  })

  it('returns null without votes', () => {
    expect(pickWinner(['a', 'b'], [])).toBeNull()
  })
})

describe('describeLeader', () => {
  const titles = { a: 'Alpha', b: 'Beta', c: 'Gamma' }
  it('describes each situation in plain words', () => {
    expect(describeLeader(tallyPoll(['a', 'b'], []), titles)).toMatch(/no votes yet/i)
    expect(describeLeader(tallyPoll(['a', 'b'], votes('a')), titles)).toBe('“Alpha” is in the lead · 1 vote so far')
    expect(describeLeader(tallyPoll(['a', 'b'], votes('a', 'b')), titles)).toBe('“Alpha” and “Beta” are tied · 2 votes so far')
    expect(describeLeader(tallyPoll(['a', 'b', 'c'], votes('a', 'b', 'c')), titles)).toMatch(/3-way tie/)
  })
})

describe('normalizePollDraft', () => {
  it('trims the title and removes repeated books', () => {
    expect(normalizePollDraft('  Next   read? ', ['a', 'b', 'a'])).toEqual({ title: 'Next read?', bookIds: ['a', 'b'] })
  })

  it('rejects bad drafts with friendly messages', () => {
    expect(() => normalizePollDraft('', ['a', 'b'])).toThrow(/title/i)
    expect(() => normalizePollDraft('x'.repeat(121), ['a', 'b'])).toThrow(/120/)
    expect(() => normalizePollDraft('Vote', ['a'])).toThrow(/at least 2/)
    expect(() => normalizePollDraft('Vote', ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'])).toThrow(/no more than 8/)
  })
})

describe('sortPolls', () => {
  it('puts open polls first, then newest', () => {
    const poll = (id: string, status: Poll['status'], createdAtMillis: number): Poll => ({ id, title: id, bookIds: ['a', 'b'], status, createdBy: 'u', createdAtMillis })
    expect(sortPolls([poll('old-closed', 'closed', 1), poll('new-closed', 'closed', 5), poll('open', 'open', 2)]).map((entry) => entry.id))
      .toEqual(['open', 'new-closed', 'old-closed'])
  })
})
