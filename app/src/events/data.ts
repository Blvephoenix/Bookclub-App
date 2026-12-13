import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, orderBy, query, setDoc } from 'firebase/firestore'
import type { FirebaseServices } from '../lib/firebase/client'
import { eventFromData, type ClubEvent } from '../lib/events'
import { rsvpFromData, type Rsvp, type RsvpStatus } from '../lib/rsvp'
import { rsvpPayload } from './payloads'

/** A listener result that remembers which document/collection it belongs to, so stale data is never shown after navigating. */
type Keyed<Value> = { key: string; value: Value; error: string | null }

function useKeyed<Value>(key: string): [Keyed<Value> | null, (next: Keyed<Value>) => void] {
  const [state, setState] = useState<Keyed<Value> | null>(null)
  return [state && state.key === key ? state : null, setState]
}

/** Every gathering in the club (oldest first). `events` is null while loading. */
export function useClubEvents(services: FirebaseServices, clubId: string): { events: ClubEvent[] | null; error: string | null } {
  const key = clubId
  const [state, set] = useKeyed<ClubEvent[]>(key)
  useEffect(() => {
    const eventsQuery = query(collection(services.firestore, 'clubs', clubId, 'events'), orderBy('startsAt', 'asc'))
    return onSnapshot(eventsQuery, (snapshot) => {
      set({ key, value: snapshot.docs.flatMap((entry) => eventFromData(entry.id, entry.data()) ?? []), error: null })
    }, () => set({ key, value: [], error: 'We couldn’t load your club’s gatherings. Check your internet and try again.' }))
  }, [clubId, key, services.firestore, set])
  return { events: state?.value ?? null, error: state?.error ?? null }
}

/** One gathering, live. `loaded` turns true once we know whether it exists. */
export function useClubEvent(services: FirebaseServices, clubId: string, eventId: string | undefined): { event: ClubEvent | null; loaded: boolean; error: string | null } {
  const key = `${clubId}/${eventId ?? ''}`
  const [state, set] = useKeyed<ClubEvent | null>(key)
  useEffect(() => {
    if (!eventId) return
    return onSnapshot(doc(services.firestore, 'clubs', clubId, 'events', eventId), (snapshot) => {
      set({ key, value: snapshot.exists() ? eventFromData(snapshot.id, snapshot.data()) : null, error: null })
    }, () => set({ key, value: null, error: 'We couldn’t open this gathering. Check your internet and try again.' }))
  }, [clubId, eventId, key, services.firestore, set])
  return { event: state?.value ?? null, loaded: !eventId || state !== null, error: state?.error ?? null }
}

/** Everyone's replies to one gathering. `rsvps` is null while loading. */
export function useEventRsvps(services: FirebaseServices, clubId: string, eventId: string): { rsvps: Rsvp[] | null; error: string | null } {
  const key = `${clubId}/${eventId}`
  const [state, set] = useKeyed<Rsvp[]>(key)
  useEffect(() => {
    return onSnapshot(collection(services.firestore, 'clubs', clubId, 'events', eventId, 'rsvps'), (snapshot) => {
      set({ key, value: snapshot.docs.flatMap((entry) => rsvpFromData(entry.id, entry.data()) ?? []), error: null })
    }, () => set({ key, value: [], error: 'We couldn’t load the replies just now.' }))
  }, [clubId, eventId, key, services.firestore, set])
  return { rsvps: state?.value ?? null, error: state?.error ?? null }
}

/** Saves (or replaces) the member's own reply. */
export async function saveRsvp(services: FirebaseServices, clubId: string, eventId: string, uid: string, status: RsvpStatus, bringing = ''): Promise<void> {
  await setDoc(doc(services.firestore, 'clubs', clubId, 'events', eventId, 'rsvps', uid), rsvpPayload(status, bringing))
}

/** The little we need to know about a saved book to offer it in a list or link to it. */
export type BookOption = { id: string; title: string; authors: string[]; coverURL?: string }

function bookOptionFromData(id: string, data: Record<string, unknown>): BookOption {
  return {
    id,
    title: typeof data.title === 'string' && data.title ? data.title : 'Untitled book',
    authors: Array.isArray(data.authors) ? data.authors.filter((author): author is string => typeof author === 'string') : [],
    coverURL: typeof data.coverURL === 'string' && data.coverURL.startsWith('https://') ? data.coverURL : undefined,
  }
}

/** The club's saved books, sorted by title. `books` is null while loading. */
export function useClubBookOptions(services: FirebaseServices, clubId: string): { books: BookOption[] | null; error: string | null } {
  const key = clubId
  const [state, set] = useKeyed<BookOption[]>(key)
  useEffect(() => {
    return onSnapshot(collection(services.firestore, 'clubs', clubId, 'books'), (snapshot) => {
      const value = snapshot.docs
        .map((entry) => bookOptionFromData(entry.id, entry.data()))
        .sort((left, right) => left.title.localeCompare(right.title, 'en', { sensitivity: 'base' }))
      set({ key, value, error: null })
    }, () => set({ key, value: [], error: 'We couldn’t load the club’s books, so you can’t pick one right now.' }))
  }, [clubId, key, services.firestore, set])
  return { books: state?.value ?? null, error: state?.error ?? null }
}

/** One saved book (for the gathering page). `book` is null while loading or if it was removed. */
export function useClubBook(services: FirebaseServices, clubId: string, bookId: string | undefined): { book: BookOption | null; loaded: boolean } {
  const key = `${clubId}/${bookId ?? ''}`
  const [state, set] = useKeyed<BookOption | null>(key)
  useEffect(() => {
    if (!bookId) return
    return onSnapshot(doc(services.firestore, 'clubs', clubId, 'books', bookId), (snapshot) => {
      const data = snapshot.data()
      set({ key, value: data ? bookOptionFromData(snapshot.id, data) : null, error: null })
    }, () => set({ key, value: null, error: null }))
  }, [bookId, clubId, key, services.firestore, set])
  return { book: state?.value ?? null, loaded: !bookId || state !== null }
}
