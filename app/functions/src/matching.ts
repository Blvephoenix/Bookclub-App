// Pure gift-exchange matching rules, kept free of Firebase so they can be tested on their own.

/**
 * Works out how matches change when `leaverUid` drops out of a drawn exchange.
 * Returns only the givers whose match changes; `null` means there is nobody
 * left for them to buy for.
 */
export function reassignAfterLeaving(recipientOf: ReadonlyMap<string, string>, leaverUid: string): Map<string, string | null> {
  const changes = new Map<string, string | null>()
  const inherited = recipientOf.get(leaverUid)
  const giver = [...recipientOf].find(([uid, recipient]) => recipient === leaverUid && uid !== leaverUid)?.[0]
  if (!giver) return changes
  if (inherited && inherited !== giver) {
    changes.set(giver, inherited)
    return changes
  }
  // The two had drawn each other, so taking over the match would mean buying for
  // oneself. Join another pair instead: that giver buys for this one, and this
  // one takes over their recipient.
  const other = [...recipientOf].find(([uid, recipient]) => uid !== giver && uid !== leaverUid && recipient !== leaverUid && recipient !== giver)
  if (!other) {
    changes.set(giver, null)
    return changes
  }
  changes.set(other[0], giver)
  changes.set(giver, other[1])
  return changes
}
