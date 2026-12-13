import { useEffect, useState } from 'react'
import { collection, onSnapshot, type DocumentData } from 'firebase/firestore'
import type { FirebaseServices } from './firebase/client'

/**
 * Live contents of a club sub-collection as plain objects with an `id`.
 * Returns `null` while loading and `[]` if the read fails.
 */
export function useClubCollection<Item extends { id: string }>(services: FirebaseServices, clubId: string, name: string): Item[] | null {
  const [items, setItems] = useState<Item[] | null>(null)
  useEffect(() => {
    setItems(null)
    return onSnapshot(collection(services.firestore, 'clubs', clubId, name), (snapshot) => {
      setItems(snapshot.docs.map((entry) => ({ id: entry.id, ...(entry.data() as DocumentData) }) as Item))
    }, () => setItems([]))
  }, [clubId, name, services.firestore])
  return items
}
