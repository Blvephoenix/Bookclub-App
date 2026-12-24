import { collection, doc, getDoc, getDocs, query, serverTimestamp, updateDoc, where, writeBatch } from 'firebase/firestore'
import { memberFromData, type ClubMember } from './club'
import type { FirebaseServices } from './firebase/client'
import { profileCompleteness } from './members'

export type OwnProfile = { clubId: string; clubName: string; member: ClubMember }

/** The signed-in person's profile in each of their clubs. */
export async function ownProfiles(services: FirebaseServices, uid: string): Promise<OwnProfile[]> {
  const memberships = await getDocs(query(collection(services.firestore, 'users', uid, 'clubMemberships'), where('status', '==', 'active')))
  const profiles = await Promise.all(memberships.docs.map(async (entry) => {
    const snapshot = await getDoc(doc(services.firestore, 'clubs', entry.id, 'members', uid)).catch(() => null)
    const name = entry.data().clubNameForSwitcher
    return snapshot?.exists() ? [{ clubId: entry.id, clubName: typeof name === 'string' ? name : 'another club', member: memberFromData(uid, snapshot.data()) }] : []
  }))
  return profiles.flat()
}

/** The fullest of those profiles, if any of them says something worth bringing to a new club. */
export function fullestProfile(profiles: readonly OwnProfile[]): OwnProfile | null {
  const ranked = profiles.map((profile) => ({ profile, filled: profileCompleteness(profile.member).filled })).filter((entry) => entry.filled > 0)
  return ranked.sort((left, right) => right.filled - left.filled)[0]?.profile ?? null
}

/** Copies someone's details into a club they just joined or started. Which emails they get stays a choice per club. */
export async function bringProfile(services: FirebaseServices, clubId: string, uid: string, { member }: OwnProfile) {
  await updateDoc(doc(services.firestore, 'clubs', clubId, 'members', uid), {
    displayName: member.displayName,
    about: member.about,
    sharedLocationLabel: member.sharedLocationLabel ?? '',
    favoriteAuthors: member.favoriteAuthors,
    favoriteBooks: member.favoriteBooks,
    genres: member.genres,
    hobbies: member.hobbies,
    ...(member.birthdayMonth && member.birthdayDay ? { birthdayMonth: member.birthdayMonth, birthdayDay: member.birthdayDay } : {}),
    favoriteTreats: member.favoriteTreats,
    favoriteDrinks: member.favoriteDrinks,
    favoriteStores: member.favoriteStores,
    wishlist: member.wishlist,
    giftAvoid: member.giftAvoid,
    profileUpdatedAt: serverTimestamp(),
  })
}

/** Saves the same details to several clubs at once: all of them or none. */
export async function saveToClubs(services: FirebaseServices, clubIds: readonly string[], uid: string, details: Record<string, unknown>) {
  const batch = writeBatch(services.firestore)
  for (const clubId of clubIds) batch.update(doc(services.firestore, 'clubs', clubId, 'members', uid), { ...details, profileUpdatedAt: serverTimestamp() })
  await batch.commit()
}
