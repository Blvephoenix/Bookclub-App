// Pure gift-exchange matching rules, kept free of Firebase so they can be tested on their own.

export type Pair = { a: string; b: string }
/** Says whether `giver` may buy for `recipient`. */
export type Allowed = (giver: string, recipient: string) => boolean

/** People who should not draw each other, such as couples. Applies in both directions. */
export function allowedBy(pairs: readonly Pair[]): Allowed {
  const apart = new Set(pairs.flatMap(({ a, b }) => [`${a}\n${b}`, `${b}\n${a}`]))
  return (giver, recipient) => giver !== recipient && !apart.has(`${giver}\n${recipient}`)
}

/** Reads the saved list defensively: only complete pairs of two different people count. */
export function pairsFromData(value: unknown): Pair[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => {
    const { a, b } = (entry ?? {}) as { a?: unknown; b?: unknown }
    return typeof a === 'string' && typeof b === 'string' && a && b && a !== b ? [{ a, b }] : []
  }).slice(0, 100)
}

export type RandomInt = (max: number) => number

function shuffled<Item>(items: readonly Item[], randomInt: RandomInt): Item[] {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = randomInt(index + 1)
    ;[result[index], result[swap]] = [result[swap], result[index]]
  }
  return result
}

const QUICK_TRIES = 200

/**
 * Pairs every giver with a recipient so that everyone gives once and receives
 * once, respecting `allowed`. Returns null when that is impossible.
 *
 * Reshuffling until the draw fits makes every valid draw equally likely. When
 * the rules are so tight that this rarely works, it falls back to a search that
 * always finds a valid draw if there is one.
 */
export function drawAssignments(people: readonly string[], allowed: Allowed, randomInt: RandomInt): Map<string, string> | null {
  if (people.length < 2) return null
  for (let attempt = 0; attempt < QUICK_TRIES; attempt += 1) {
    const recipients = shuffled(people, randomInt)
    if (people.every((giver, index) => allowed(giver, recipients[index]))) {
      return new Map(people.map((giver, index) => [giver, recipients[index]]))
    }
  }
  // Augmenting paths (maximum bipartite matching), in random order.
  const giverOf = new Map<string, string>()
  const options = new Map(people.map((giver) => [giver, shuffled(people.filter((recipient) => allowed(giver, recipient)), randomInt)]))
  const place = (giver: string, tried: Set<string>): boolean => {
    for (const recipient of options.get(giver)!) {
      if (tried.has(recipient)) continue
      tried.add(recipient)
      const current = giverOf.get(recipient)
      if (current === undefined || place(current, tried)) {
        giverOf.set(recipient, giver)
        return true
      }
    }
    return false
  }
  for (const giver of shuffled(people, randomInt)) if (!place(giver, new Set())) return null
  return new Map([...giverOf].map(([recipient, giver]) => [giver, recipient]))
}

/**
 * Works out how matches change when `leaverUid` drops out of a drawn exchange:
 * whoever drew the leaver takes over the leaver's recipient. If that would mean
 * buying for oneself or for someone they should not draw, they trade with one
 * other giver instead. Returns only the givers whose match changes; `null`
 * means there is nobody left for them to buy for.
 */
export function reassignAfterLeaving(recipientOf: ReadonlyMap<string, string>, leaverUid: string, allowed: Allowed = allowedBy([])): Map<string, string | null> {
  const changes = new Map<string, string | null>()
  const inherited = recipientOf.get(leaverUid)
  const giver = [...recipientOf].find(([uid, recipient]) => recipient === leaverUid && uid !== leaverUid)?.[0]
  if (!giver || !inherited) return changes
  if (allowed(giver, inherited)) return changes.set(giver, inherited)
  const others = [...recipientOf].filter(([uid, recipient]) => uid !== giver && uid !== leaverUid && recipient !== leaverUid)
  const trade = others.find(([uid, recipient]) => allowed(uid, inherited) && allowed(giver, recipient))
    // Nobody can trade within the rules: a couple drawing each other beats someone going without.
    ?? (inherited === giver ? others.find(([uid, recipient]) => uid !== inherited && recipient !== giver) : undefined)
  if (trade) return changes.set(trade[0], inherited).set(giver, trade[1])
  return changes.set(giver, inherited === giver ? null : inherited)
}
