import { useEffect, useState } from 'react'
import { addDoc, collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where, writeBatch, type DocumentData, type QuerySnapshot } from 'firebase/firestore'
import type { FirebaseServices } from '../lib/firebase/client'

export const COMMENT_MAX = 2000

/** What a comment is about: one gathering or one book, e.g. "events/abc". */
export type CommentTarget = `events/${string}` | `books/${string}`
export type ClubComment = { id: string; target: string; uid: string; text: string; spoiler: boolean; createdAt: Date; edited: boolean }

function read(snapshot: QuerySnapshot<DocumentData>): ClubComment[] {
  return snapshot.docs.flatMap((entry) => {
    // A comment just posted from this device has no server time yet; treat it as "now".
    const data = entry.data({ serverTimestamps: 'estimate' })
    if (typeof data.text !== 'string' || typeof data.uid !== 'string' || typeof data.target !== 'string') return []
    return [{ id: entry.id, target: data.target, uid: data.uid, text: data.text, spoiler: data.spoiler === true, createdAt: data.createdAt?.toDate?.() ?? new Date(), edited: Boolean(data.editedAt) }]
  })
}

/** Everything said about one gathering or book, oldest first. `null` while loading. */
export function useComments(services: FirebaseServices, clubId: string, target: CommentTarget): { comments: ClubComment[] | null; failed: boolean } {
  const [state, setState] = useState<{ key: string; comments: ClubComment[]; failed: boolean } | null>(null)
  const key = `${clubId}/${target}`
  useEffect(() => onSnapshot(
    query(collection(services.firestore, 'clubs', clubId, 'comments'), where('target', '==', target)),
    (snapshot) => setState({ key, failed: false, comments: read(snapshot).sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime()) }),
    () => setState({ key, failed: true, comments: [] }),
  ), [clubId, key, services.firestore, target])
  return state?.key === key ? state : { comments: null, failed: false }
}

/** The newest few comments anywhere in the club, for Home. */
export function useLatestComments(services: FirebaseServices, clubId: string, count: number): ClubComment[] {
  const [comments, setComments] = useState<ClubComment[]>([])
  useEffect(() => onSnapshot(
    query(collection(services.firestore, 'clubs', clubId, 'comments'), orderBy('createdAt', 'desc'), limit(count)),
    (snapshot) => setComments(read(snapshot)),
    () => setComments([]),
  ), [clubId, count, services.firestore])
  return comments
}

export function postComment(services: FirebaseServices, clubId: string, target: CommentTarget, uid: string, text: string, spoiler: boolean) {
  return addDoc(collection(services.firestore, 'clubs', clubId, 'comments'), { target, uid, text: text.trim().slice(0, COMMENT_MAX), ...(spoiler ? { spoiler } : {}), createdAt: serverTimestamp() })
}

export function editComment(services: FirebaseServices, clubId: string, id: string, text: string, spoiler: boolean) {
  return updateDoc(doc(services.firestore, 'clubs', clubId, 'comments', id), { text: text.trim().slice(0, COMMENT_MAX), spoiler, editedAt: serverTimestamp() })
}

export function removeComment(services: FirebaseServices, clubId: string, id: string) {
  return deleteDoc(doc(services.firestore, 'clubs', clubId, 'comments', id))
}

/** Tidies up the conversation when an organizer deletes what it was about. */
export async function removeCommentsAbout(services: FirebaseServices, clubId: string, target: CommentTarget) {
  const found = await getDocs(query(collection(services.firestore, 'clubs', clubId, 'comments'), where('target', '==', target)))
  for (let start = 0; start < found.docs.length; start += 400) {
    const batch = writeBatch(services.firestore)
    for (const entry of found.docs.slice(start, start + 400)) batch.delete(entry.ref)
    await batch.commit()
  }
}
