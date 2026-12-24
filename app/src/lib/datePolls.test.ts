import { describe, expect, it } from 'vitest'
import { dateAnswerFromData, normalizeDatePoll, tallyDates } from './datePolls'

const parse = (value: string) => new Date(`${value}Z`)

describe('date polls', () => {
  it('counts who can make each date and finds the ones that suit most people', () => {
    const answers = [{ uid: 'a', picks: [0, 1] }, { uid: 'b', picks: [1, 2] }, { uid: 'c', picks: [2] }, { uid: 'd', picks: [] }]
    expect(tallyDates(3, answers)).toEqual({ people: [['a'], ['a', 'b'], ['b', 'c']], best: [1, 2] })
    expect(tallyDates(2, [])).toEqual({ people: [[], []], best: [] })
  })
  it('ignores malformed and repeated picks', () => {
    expect(dateAnswerFromData('a', { picks: [1, 1, 'x', 2.5] })).toEqual({ uid: 'a', picks: [1] })
  })
  it('sorts the dates and refuses unusable ones', () => {
    const now = Date.parse('2027-01-01T00:00Z')
    expect(normalizeDatePoll(' Chat ', ['2027-02-02T10:00', '', '2027-01-05T10:00'], parse, now).options.map((date) => date.toISOString())).toEqual(['2027-01-05T10:00:00.000Z', '2027-02-02T10:00:00.000Z'])
    expect(() => normalizeDatePoll('Chat', ['2027-01-05T10:00', '2027-01-05T10:00'], parse, now)).toThrow(/two different/)
    expect(() => normalizeDatePoll('Chat', ['2026-01-05T10:00', '2027-01-05T10:00'], parse, now)).toThrow(/already passed/)
  })
})
