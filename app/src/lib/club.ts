import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import type { FirebaseServices } from './firebase/client'

export type ClubRole = 'owner' | 'admin' | 'member'

/** The club the signed-in member currently has selected. Passed to every page. */
export type ClubContext = {
  clubId: string
  clubName: string
  role: ClubRole
}

export function canManageClub(club: Pick<ClubContext, 'role'>): boolean {
  return club.role === 'owner' || club.role === 'admin'
}

/** clubs/{clubId} — written only by Cloud Functions. */
export type ClubDoc = {
  name: string
  description: string
  timezone: string
  /** Book the club is reading now (id in clubs/{clubId}/books). */
  currentBookId?: string
  plan?: 'free' | 'pro'
}

export function useClubDoc(services: FirebaseServices, clubId: string): ClubDoc | null {
  const [club, setClub] = useState<ClubDoc | null>(null)
  useEffect(() => onSnapshot(doc(services.firestore, 'clubs', clubId), (snapshot) => {
    const data = snapshot.data()
    if (!data) { setClub(null); return }
    setClub({
      name: typeof data.name === 'string' ? data.name : 'Book club',
      description: typeof data.description === 'string' ? data.description : '',
      timezone: typeof data.timezone === 'string' ? data.timezone : 'UTC',
      currentBookId: typeof data.currentBookId === 'string' && data.currentBookId ? data.currentBookId : undefined,
      plan: data.plan === 'pro' ? 'pro' : 'free',
    })
  }, () => setClub(null)), [clubId, services.firestore])
  return club
}

/** clubs/{clubId}/members/{uid} — the member's profile for this club. */
export type ClubMember = {
  uid: string
  displayName: string
  photoURL?: string
  role: ClubRole
  about: string
  favoriteAuthors: string[]
  favoriteBooks: string[]
  genres: string[]
  hobbies: string[]
  sharedLocationLabel?: string
  // Gift-friendly details. All optional; a birthday never includes a year.
  birthdayMonth?: number
  birthdayDay?: number
  favoriteTreats: string[]
  favoriteDrinks: string[]
  favoriteStores: string[]
  wishlist: string[]
  giftAvoid: string[]
  /** false = the member opted out of reminder emails. */
  emailReminders: boolean
  /** false = the member opted out of emails about new and changed plans, votes and comments. */
  emailUpdates: boolean
  /** false = the member opted out of hearing about birthdays a week ahead. */
  emailBirthdays: boolean
  /** true = a page an organizer keeps for someone without an account; `uid` is then the page's id. */
  managed?: boolean
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

export function memberFromData(uid: string, data: Record<string, unknown>): ClubMember {
  const month = typeof data.birthdayMonth === 'number' ? data.birthdayMonth : undefined
  const day = typeof data.birthdayDay === 'number' ? data.birthdayDay : undefined
  return {
    uid,
    displayName: typeof data.displayName === 'string' && data.displayName ? data.displayName : 'Book club member',
    photoURL: typeof data.photoURL === 'string' && data.photoURL.startsWith('https://') ? data.photoURL : undefined,
    role: data.role === 'owner' || data.role === 'admin' ? data.role : 'member',
    about: typeof data.about === 'string' ? data.about : '',
    favoriteAuthors: stringList(data.favoriteAuthors),
    favoriteBooks: stringList(data.favoriteBooks),
    genres: stringList(data.genres),
    hobbies: stringList(data.hobbies),
    sharedLocationLabel: typeof data.sharedLocationLabel === 'string' && data.sharedLocationLabel ? data.sharedLocationLabel : undefined,
    birthdayMonth: month && day ? month : undefined,
    birthdayDay: month && day ? day : undefined,
    favoriteTreats: stringList(data.favoriteTreats),
    favoriteDrinks: stringList(data.favoriteDrinks),
    favoriteStores: stringList(data.favoriteStores),
    wishlist: stringList(data.wishlist),
    giftAvoid: stringList(data.giftAvoid),
    emailReminders: data.emailReminders !== false,
    emailUpdates: data.emailUpdates !== false,
    emailBirthdays: data.emailBirthdays !== false,
  }
}

/** Live list of active members, sorted by name. `null` while loading. */
export function useClubMembers(services: FirebaseServices, clubId: string): ClubMember[] | null {
  const [members, setMembers] = useState<ClubMember[] | null>(null)
  useEffect(() => {
    const membersQuery = query(collection(services.firestore, 'clubs', clubId, 'members'), where('status', '==', 'active'))
    return onSnapshot(membersQuery, (snapshot) => {
      setMembers(snapshot.docs
        .map((entry) => memberFromData(entry.id, entry.data()))
        .sort((left, right) => left.displayName.localeCompare(right.displayName)))
    }, () => setMembers([]))
  }, [clubId, services.firestore])
  return members
}

/**
 * People the organizers keep a page for because they have no account. They are
 * kept apart from members on purpose: they can't reply, vote, host or sign in.
 */
export function useClubPeople(services: FirebaseServices, clubId: string): ClubMember[] | null {
  const [people, setPeople] = useState<ClubMember[] | null>(null)
  useEffect(() => onSnapshot(collection(services.firestore, 'clubs', clubId, 'people'), (snapshot) => {
    setPeople(snapshot.docs
      .map((entry) => ({ ...memberFromData(entry.id, entry.data()), photoURL: undefined, role: 'member' as const, managed: true }))
      .sort((left, right) => left.displayName.localeCompare(right.displayName)))
  }, () => setPeople([])), [clubId, services.firestore])
  return people
}

/** The signed-in member's own name in this club, live. `null` until it is known. */
export function useOwnName(services: FirebaseServices, clubId: string, uid: string): string | null {
  const [name, setName] = useState<string | null>(null)
  useEffect(() => onSnapshot(doc(services.firestore, 'clubs', clubId, 'members', uid), (snapshot) => {
    const value = snapshot.data()?.displayName
    setName(typeof value === 'string' && value !== 'Book club member' ? value : null)
  }, () => setName(null)), [clubId, services.firestore, uid])
  return name
}

export function memberName(members: ClubMember[] | null, uid: string | undefined, fallback = 'A former member'): string {
  if (!uid) return fallback
  return members?.find((member) => member.uid === uid)?.displayName ?? fallback
}

/** Calls a Cloud Function by name and returns its data. */
export async function callFunction<Request, Response>(services: FirebaseServices, name: string, data: Request): Promise<Response> {
  const callable = httpsCallable<Request, Response>(services.functions, name)
  return (await callable(data)).data
}

/**
 * Turns an error into a sentence a member can act on. Plain `Error`s thrown by
 * our own validation keep their message; Firebase errors (which carry a `code`)
 * are mapped, and `functions/*` errors show the server's message when it is
 * meant for people.
 */
export function friendlyError(cause: unknown, fallback: string): string {
  if (typeof cause === 'object' && cause !== null && 'code' in cause) {
    const code = String((cause as { code: unknown }).code)
    const raw = 'message' in cause && typeof (cause as { message: unknown }).message === 'string' ? (cause as { message: string }).message : ''
    // The Firebase SDK can add the HTTP status to the end of a message, e.g. "… for a new one. [400]".
    const message = raw.replace(/\s*\[\d{3}\]$/, '')
    if (code.includes('permission-denied')) return 'You do not have permission to do that.'
    if (code.includes('unauthenticated')) return 'Please sign in again.'
    if (code.startsWith('functions/') && message && !/^(internal|unavailable|deadline[- ]exceeded)$/i.test(message.trim())) return message
    if (code.includes('unavailable') || code.includes('deadline-exceeded')) return 'The connection dropped. Check your internet and try again.'
    return fallback
  }
  return cause instanceof Error && cause.message ? cause.message : fallback
}

export type BillingStatus = {
  plan: 'free' | 'pro'
  /** false until the operator has connected Stripe. */
  billingEnabled: boolean
  aiUsed: number
  aiLimit: number
  renewsAt: string | null
  /** false until the operator has connected an email service. */
  emailEnabled: boolean
}

export function useBillingStatus(services: FirebaseServices, clubId: string): { status: BillingStatus | null; refresh: () => void } {
  const [status, setStatus] = useState<BillingStatus | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let cancelled = false
    callFunction<{ clubId: string }, BillingStatus>(services, 'billingStatus', { clubId })
      .then((result) => { if (!cancelled) setStatus(result) })
      .catch(() => { if (!cancelled) setStatus(null) })
    return () => { cancelled = true }
  }, [clubId, services, tick])
  return { status, refresh: () => setTick((value) => value + 1) }
}

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const

export function formatBirthday(month?: number, day?: number): string {
  if (!month || !day || month < 1 || month > 12) return ''
  return `${MONTH_NAMES[month - 1]} ${day}`
}

/** Days from `today` until the next occurrence of a month/day birthday (0 = today). */
export function daysUntilBirthday(month: number, day: number, today = new Date()): number {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  let next = new Date(start.getFullYear(), month - 1, day)
  if (next < start) next = new Date(start.getFullYear() + 1, month - 1, day)
  return Math.round((next.getTime() - start.getTime()) / 86_400_000)
}
