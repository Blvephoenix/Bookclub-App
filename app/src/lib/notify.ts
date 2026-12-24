import { useEffect, useState } from 'react'
import { callFunction, friendlyError, type BillingStatus } from './club'
import type { FirebaseServices } from './firebase/client'

export type NoticeKind = 'eventCreated' | 'eventChanged' | 'eventCancelled' | 'eventRestored' | 'bookVote' | 'dateVote'

/** Whether club emails are switched on for LitSync. Asked once per visit; `null` until known. */
const answers = new Map<string, Promise<boolean>>()

export function useEmailEnabled(services: FirebaseServices, clubId: string): boolean | null {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  useEffect(() => {
    let cancelled = false
    const known = answers.get(clubId) ?? callFunction<{ clubId: string }, BillingStatus>(services, 'billingStatus', { clubId }).then((status) => status.emailEnabled === true)
    answers.set(clubId, known)
    known.then((value) => { if (!cancelled) setEnabled(value) }, () => { answers.delete(clubId); if (!cancelled) setEnabled(null) })
    return () => { cancelled = true }
  }, [clubId, services])
  return enabled
}

/**
 * Emails the club about something that has already been saved. Never throws: a
 * failed email must not look like a failed save. Returns a sentence to show, or
 * '' when there is nothing worth saying.
 */
export async function notifyClub(services: FirebaseServices, clubId: string, kind: NoticeKind, id: string, series = false): Promise<string> {
  try {
    const { sent } = await callFunction<Record<string, unknown>, { sent: number }>(services, 'notifyClub', { clubId, kind, id, ...(series ? { series } : {}) })
    return sent > 0 ? `Emailed ${sent} ${sent === 1 ? 'member' : 'members'}.` : ''
  } catch (cause) {
    return friendlyError(cause, 'Your change is saved, but the email couldn’t be sent just now.')
  }
}
