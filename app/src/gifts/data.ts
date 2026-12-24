import { useEffect, useState } from 'react'
import { addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore'
import type { FirebaseServices } from '../lib/firebase/client'

export const GIFT_NOTE_MAX = 300

/** clubs/{clubId}/gifting/{recipientId}/notes/{id}. The recipient can never read these. */
export type GiftNote = {
  id: string
  uid: string
  text: string
  /** true = "I'm getting this", false = just an idea for anyone. */
  getting: boolean
  given: boolean
  /** The wish-list entry this is about, exactly as written there. */
  item?: string
  createdAt: Date
}

const notesPath = (clubId: string, recipientId: string) => ['clubs', clubId, 'gifting', recipientId, 'notes'] as const

/** Everyone's plans for one person, oldest first. Pass `enabled: false` on someone's own page, where reading is refused. */
export function useGiftNotes(services: FirebaseServices, clubId: string, recipientId: string, enabled: boolean): { notes: GiftNote[] | null; failed: boolean } {
  const key = `${clubId}/${recipientId}`
  const [state, setState] = useState<{ key: string; notes: GiftNote[]; failed: boolean } | null>(null)
  useEffect(() => {
    if (!enabled) return
    return onSnapshot(collection(services.firestore, ...notesPath(clubId, recipientId)), (snapshot) => {
      setState({ key, failed: false, notes: snapshot.docs.flatMap((entry) => {
        const data = entry.data({ serverTimestamps: 'estimate' })
        if (typeof data.text !== 'string' || typeof data.uid !== 'string') return []
        return [{ id: entry.id, uid: data.uid, text: data.text, getting: data.getting === true, given: data.given === true, item: typeof data.item === 'string' ? data.item : undefined, createdAt: data.createdAt?.toDate?.() ?? new Date() }]
      }).sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime()) })
    }, () => setState({ key, notes: [], failed: true }))
  }, [clubId, enabled, key, recipientId, services.firestore])
  return state?.key === key ? state : { notes: null, failed: false }
}

export function addGiftNote(services: FirebaseServices, clubId: string, recipientId: string, uid: string, note: { text: string; getting: boolean; item?: string }) {
  return addDoc(collection(services.firestore, ...notesPath(clubId, recipientId)), {
    uid, text: note.text.trim().slice(0, GIFT_NOTE_MAX), getting: note.getting, ...(note.item ? { item: note.item.slice(0, 80) } : {}), createdAt: serverTimestamp(),
  })
}

export function updateGiftNote(services: FirebaseServices, clubId: string, recipientId: string, id: string, changes: Partial<Pick<GiftNote, 'text' | 'getting' | 'given'>>) {
  return updateDoc(doc(services.firestore, ...notesPath(clubId, recipientId), id), { ...changes, editedAt: serverTimestamp() })
}

export function removeGiftNote(services: FirebaseServices, clubId: string, recipientId: string, id: string) {
  return deleteDoc(doc(services.firestore, ...notesPath(clubId, recipientId), id))
}

/** Deletes a page an organizer keeps, along with the gift plans on it. */
export async function removePerson(services: FirebaseServices, clubId: string, personId: string) {
  const notes = await getDocs(collection(services.firestore, ...notesPath(clubId, personId)))
  for (let start = 0; start < notes.docs.length; start += 400) {
    const batch = writeBatch(services.firestore)
    for (const note of notes.docs.slice(start, start + 400)) batch.delete(note.ref)
    await batch.commit()
  }
  await deleteDoc(doc(services.firestore, 'clubs', clubId, 'people', personId))
}
