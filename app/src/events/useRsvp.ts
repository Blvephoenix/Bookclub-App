import { useState } from 'react'
import { friendlyError } from '../lib/club'
import type { FirebaseServices } from '../lib/firebase/client'
import type { Rsvp, RsvpStatus } from '../lib/rsvp'
import { saveRsvp, useEventRsvps } from './data'

export type RsvpControl = {
  /** Everyone's replies; null while loading. */
  rsvps: Rsvp[] | null
  /** The signed-in member's own reply, if any. */
  mine: Rsvp | null
  saving: boolean
  /** A problem loading or saving, in plain words. */
  error: string | null
  choose: (status: RsvpStatus) => Promise<void>
  /** Resolves true when the item was saved. */
  saveBringing: (text: string) => Promise<boolean>
}

/** Loads the replies for one gathering and lets the member set their own. */
export function useRsvp(services: FirebaseServices, clubId: string, eventId: string, uid: string): RsvpControl {
  const { rsvps, error: loadError } = useEventRsvps(services, clubId, eventId)
  const [pending, setPending] = useState(0)
  const [saveError, setSaveError] = useState<string | null>(null)
  const mine = rsvps?.find((rsvp) => rsvp.uid === uid) ?? null

  async function write(status: RsvpStatus, bringing: string): Promise<boolean> {
    setPending((count) => count + 1)
    setSaveError(null)
    try {
      await saveRsvp(services, clubId, eventId, uid, status, bringing)
      return true
    } catch (cause) {
      setSaveError(friendlyError(cause, 'We couldn’t save your reply. Please try again.'))
      return false
    } finally {
      setPending((count) => count - 1)
    }
  }

  return {
    rsvps,
    mine,
    saving: pending > 0,
    error: saveError ?? loadError,
    choose: async (status) => {
      if (rsvps === null || mine?.status === status) return
      await write(status, mine?.bringing ?? '')
    },
    saveBringing: async (text) => {
      if (!mine || mine.status === 'no') return false
      return write(mine.status, text)
    },
  }
}
