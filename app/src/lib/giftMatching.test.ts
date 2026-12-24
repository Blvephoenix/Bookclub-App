import { describe, expect, it } from 'vitest'
import { reassignAfterLeaving } from '../../functions/src/matching'

function leave(matches: Map<string, string>, leaver: string) {
  const next = new Map(matches)
  const changes = reassignAfterLeaving(matches, leaver)
  next.delete(leaver)
  for (const [giver, recipient] of changes) {
    if (recipient === null) next.delete(giver)
    else next.set(giver, recipient)
  }
  return next
}

function expectValid(matches: Map<string, string>, people: string[]) {
  expect([...matches.keys()].sort()).toEqual([...people].sort())
  expect([...matches.values()].sort()).toEqual([...people].sort())
  for (const [giver, recipient] of matches) expect(recipient).not.toBe(giver)
}

/** Every way to match these people so nobody draws themself. */
function allDraws(people: string[]): Map<string, string>[] {
  const draws: Map<string, string>[] = []
  const place = (index: number, used: Set<string>, picks: string[]) => {
    if (index === people.length) { draws.push(new Map(people.map((person, at) => [person, picks[at]]))); return }
    for (const candidate of people) {
      if (candidate === people[index] || used.has(candidate)) continue
      place(index + 1, new Set([...used, candidate]), [...picks, candidate])
    }
  }
  place(0, new Set(), [])
  return draws
}

describe('reassignAfterLeaving', () => {
  it('keeps every possible draw of 3 to 6 people valid as people leave one by one', () => {
    for (const people of [['a', 'b', 'c'], ['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd', 'e'], ['a', 'b', 'c', 'd', 'e', 'f']]) {
      for (const draw of allDraws(people)) {
        for (const first of people) {
          let matches = leave(draw, first)
          let left = people.filter((person) => person !== first)
          expectValid(matches, left)
          while (left.length > 2) {
            const [next, ...rest] = left
            matches = leave(matches, next)
            left = rest
            expectValid(matches, left)
          }
        }
      }
    }
  })

  it('changes nobody else when the leaver was not taking part', () => {
    expect(reassignAfterLeaving(new Map([['a', 'b'], ['b', 'c'], ['c', 'a']]), 'z').size).toBe(0)
  })

  it('reports nobody to buy for when only one person remains', () => {
    expect(reassignAfterLeaving(new Map([['a', 'b'], ['b', 'a']]), 'b')).toEqual(new Map([['a', null]]))
  })
})
