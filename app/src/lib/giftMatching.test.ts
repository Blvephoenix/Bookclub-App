import { describe, expect, it } from 'vitest'
import { allowedBy, drawAssignments, pairsFromData, reassignAfterLeaving, type Allowed } from '../../functions/src/matching'

const randomInt = (max: number) => Math.floor(Math.random() * max)
const anyone = allowedBy([])

function leave(matches: Map<string, string>, leaver: string, allowed: Allowed) {
  const next = new Map(matches)
  const changes = reassignAfterLeaving(matches, leaver, allowed)
  next.delete(leaver)
  for (const [giver, recipient] of changes) {
    if (recipient === null) next.delete(giver)
    else next.set(giver, recipient)
  }
  return next
}

/** Everyone gives once and receives once, and nobody buys for themself. */
function problemWith(matches: Map<string, string>, people: string[]): string {
  if ([...matches.keys()].sort().join() !== [...people].sort().join()) return 'someone is not giving'
  if ([...matches.values()].sort().join() !== [...people].sort().join()) return 'someone is not receiving exactly once'
  return [...matches].some(([giver, recipient]) => giver === recipient) ? 'someone drew themself' : ''
}

/** Every way to match these people within the rules. */
function allDraws(people: string[], allowed: Allowed): Map<string, string>[] {
  const draws: Map<string, string>[] = []
  const place = (index: number, used: Set<string>, picks: string[]) => {
    if (index === people.length) { draws.push(new Map(people.map((person, at) => [person, picks[at]]))); return }
    for (const candidate of people) if (allowed(people[index], candidate) && !used.has(candidate)) place(index + 1, new Set([...used, candidate]), [...picks, candidate])
  }
  place(0, new Set(), [])
  return draws
}

describe('drawAssignments', () => {
  it('keeps couples apart in both directions', () => {
    const people = ['a', 'b', 'c', 'd', 'e', 'f']
    const allowed = allowedBy([{ a: 'a', b: 'b' }, { a: 'c', b: 'd' }])
    for (let round = 0; round < 300; round += 1) {
      const matches = drawAssignments(people, allowed, randomInt)!
      expect(problemWith(matches, people)).toBe('')
      expect([...matches].every(([giver, recipient]) => allowed(giver, recipient))).toBe(true)
    }
  })

  it('finds the draw even when the rules leave a single possibility', () => {
    // a → b → c → … → l → a is the only allowed chain, so shuffling alone would never hit it.
    const people = 'abcdefghijkl'.split('')
    const onlyNext: Allowed = (giver, recipient) => people[(people.indexOf(giver) + 1) % people.length] === recipient
    expect(drawAssignments(people, onlyNext, randomInt)).toEqual(new Map(people.map((giver, index) => [giver, people[(index + 1) % 12]])))
  })

  it('agrees with checking every possibility about when no draw exists', () => {
    const people = ['a', 'b', 'c', 'd']
    const pairs = [{ a: 'a', b: 'b' }, { a: 'a', b: 'c' }, { a: 'a', b: 'd' }, { a: 'b', b: 'c' }, { a: 'b', b: 'd' }, { a: 'c', b: 'd' }]
    for (let mask = 0; mask < 64; mask += 1) {
      const allowed = allowedBy(pairs.filter((_, index) => mask & (1 << index)))
      expect(drawAssignments(people, allowed, randomInt) !== null).toBe(allDraws(people, allowed).length > 0)
    }
  })

  it('makes every valid draw about equally likely', () => {
    const counts = new Map<string, number>()
    for (let round = 0; round < 6000; round += 1) {
      const key = [...drawAssignments(['a', 'b', 'c', 'd'], anyone, randomInt)!.values()].join('')
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    expect(counts.size).toBe(9)
    for (const count of counts.values()) expect(Math.abs(count - 667)).toBeLessThan(170)
  })

  it('ignores malformed pairs', () => {
    expect(pairsFromData([{ a: 'x', b: 'y' }, { a: 'x' }, null, { a: 'z', b: 'z' }, 'no'])).toEqual([{ a: 'x', b: 'y' }])
    expect(pairsFromData(undefined)).toEqual([])
  })
})

describe('reassignAfterLeaving', () => {
  it('keeps every possible draw of 3 to 6 people valid as people leave one by one', () => {
    let problem = ''
    for (const people of [['a', 'b', 'c'], ['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd', 'e'], ['a', 'b', 'c', 'd', 'e', 'f']]) {
      for (const draw of allDraws(people, anyone)) {
        for (const first of people) {
          let left = people.filter((person) => person !== first)
          let matches = leave(draw, first, anyone)
          problem ||= problemWith(matches, left)
          while (left.length > 2) {
            matches = leave(matches, left[0], anyone)
            left = left.slice(1)
            problem ||= problemWith(matches, left)
          }
        }
      }
    }
    expect(problem).toBe('')
  })

  it('keeps couples apart whenever trading with one other person can do it', () => {
    const people = ['a', 'b', 'c', 'd', 'e', 'f']
    const allowed = allowedBy([{ a: 'a', b: 'b' }, { a: 'c', b: 'd' }])
    let problem = ''
    let couplesMatched = 0
    let total = 0
    for (const draw of allDraws(people, allowed)) {
      for (const leaver of people) {
        const after = leave(draw, leaver, allowed)
        problem ||= problemWith(after, people.filter((person) => person !== leaver))
        total += 1
        if ([...after].some(([giver, recipient]) => !allowed(giver, recipient))) couplesMatched += 1
      }
    }
    expect(problem).toBe('')
    expect(couplesMatched / total).toBeLessThan(0.02)
  })

  it('changes nobody else when the leaver was not taking part', () => {
    expect(reassignAfterLeaving(new Map([['a', 'b'], ['b', 'c'], ['c', 'a']]), 'z').size).toBe(0)
  })

  it('reports nobody to buy for when only one person remains', () => {
    expect(reassignAfterLeaving(new Map([['a', 'b'], ['b', 'a']]), 'b')).toEqual(new Map([['a', null]]))
  })
})
