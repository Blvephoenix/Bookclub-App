// @vitest-environment node
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  Timestamp,
  type Firestore,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'

const projectId = 'demo-book-club-local'
const fixedDate = Timestamp.fromDate(new Date('2026-06-01T12:00:00.000Z'))
let testEnv: RulesTestEnvironment

function memberRecord(role: 'owner' | 'admin' | 'member') {
  return {
    displayName: `Test ${role}`,
    role,
    status: 'active',
    joinedAt: fixedDate,
    favoriteAuthors: [],
    favoriteBooks: [],
    genres: [],
    hobbies: [],
    about: '',
    profileUpdatedAt: fixedDate,
  }
}

async function seedFixtures() {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const firestore = context.firestore()
    await Promise.all([
      setDocSafe(firestore, 'clubs/club-a', { name: 'Synthetic Club A', createdAt: fixedDate }),
      setDocSafe(firestore, 'clubs/club-b', { name: 'Synthetic Club B', createdAt: fixedDate }),
      setDocSafe(firestore, 'clubs/club-a/members/member-a', memberRecord('member')),
      setDocSafe(firestore, 'clubs/club-a/members/admin-a', memberRecord('admin')),
      setDocSafe(firestore, 'clubs/club-a/members/admin-b', memberRecord('admin')),
      setDocSafe(firestore, 'clubs/club-a/members/owner-a', memberRecord('owner')),
      setDocSafe(firestore, 'clubs/club-b/members/member-b', memberRecord('member')),
      setDocSafe(firestore, 'clubs/club-a/members/removed-a', { ...memberRecord('member'), status: 'removed' }),
      setDocSafe(firestore, 'users/member-a', {
        displayName: 'Synthetic member A',
        createdAt: fixedDate,
        updatedAt: fixedDate,
      }),
      setDocSafe(firestore, 'users/member-a/clubMemberships/club-a', {
        role: 'member',
        status: 'active',
        clubNameForSwitcher: 'Synthetic Club A',
        joinedAt: fixedDate,
      }),
      setDocSafe(firestore, 'users/member-a/clubMemberships/club-b', {
        role: 'admin',
        status: 'active',
        clubNameForSwitcher: 'Stale synthetic index only',
        joinedAt: fixedDate,
      }),
      setDocSafe(firestore, 'users/member-a/archivedClubs/archived-a', {
        clubId: 'archived-a',
        clubName: 'Archived synthetic club',
        archivedAt: fixedDate,
        status: 'archived',
      }),
      setDocSafe(firestore, 'clubs/club-a/members/multi-user', memberRecord('member')),
      setDocSafe(firestore, 'clubs/club-b/members/multi-user', memberRecord('admin')),
      setDocSafe(firestore, 'clubs/club-a/events/event-a', {
        title: 'Synthetic meeting',
        startsAt: fixedDate,
        timezone: 'UTC',
        venueName: 'Preview venue',
        notes: '',
        status: 'scheduled',
        createdBy: 'admin-a',
        createdAt: fixedDate,
        updatedAt: fixedDate,
      }),
    ])
  })
}

async function setDocSafe(firestore: Firestore, path: string, value: Record<string, unknown>) {
  await setDoc(doc(firestore, path), value)
}

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  })
})

beforeEach(async () => {
  await testEnv.clearFirestore()
  await seedFixtures()
})

afterAll(async () => {
  await testEnv?.cleanup()
})

describe('Firestore club tenancy and authorization', () => {
  it('denies anonymous reads and authenticated non-member access', async () => {
    const anonymous = testEnv.unauthenticatedContext().firestore()
    const outsider = testEnv.authenticatedContext('outsider').firestore()

    await assertFails(getDoc(doc(anonymous, 'clubs/club-a')))
    await assertFails(getDoc(doc(outsider, 'clubs/club-a/events/event-a')))
  })

  it('allows active members to read their club but blocks cross-club reads', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()

    await assertSucceeds(getDoc(doc(member, 'clubs/club-a')))
    await assertSucceeds(getDoc(doc(member, 'clubs/club-a/events/event-a')))
    await assertSucceeds(getDocs(query(collection(member, 'clubs/club-a/members'), where('status', '==', 'active'))))
    await assertFails(getDoc(doc(member, 'clubs/club-b')))
    await assertFails(getDoc(doc(member, 'clubs/club-b/members/member-b')))
    await assertFails(getDoc(doc(member, 'clubs/club-a/members/removed-a')))
    await assertFails(getDoc(doc(testEnv.authenticatedContext('removed-a').firestore(), 'clubs/club-a')))

    const staleIndexUser = testEnv.authenticatedContext('member-a').firestore()
    await assertFails(getDoc(doc(staleIndexUser, 'clubs/club-b')))
    const multiClubUser = testEnv.authenticatedContext('multi-user').firestore()
    await assertSucceeds(getDoc(doc(multiClubUser, 'clubs/club-a')))
    await assertSucceeds(getDoc(doc(multiClubUser, 'clubs/club-b')))
  })

  it('allows a member to edit only profile fields on their own club profile', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const ownProfile = doc(member, 'clubs/club-a/members/member-a')
    const anotherProfile = doc(member, 'clubs/club-a/members/admin-a')

    await assertSucceeds(updateDoc(ownProfile, {
      displayName: 'Updated synthetic name',
      profileUpdatedAt: serverTimestamp(),
    }))
    await assertFails(updateDoc(ownProfile, { role: 'owner' }))
    await assertFails(updateDoc(anotherProfile, {
      displayName: 'Changed by someone else',
      profileUpdatedAt: serverTimestamp(),
    }))
  })

  it('allows admins to create events but rejects member event writes', async () => {
    const admin = testEnv.authenticatedContext('admin-a').firestore()
    const secondAdmin = testEnv.authenticatedContext('admin-b').firestore()
    const member = testEnv.authenticatedContext('member-a').firestore()
    const event = {
      title: 'Upcoming synthetic event',
      startsAt: fixedDate,
      timezone: 'UTC',
      venueName: 'Test venue',
      notes: '',
      status: 'scheduled',
      createdBy: 'admin-a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }

    const eventRef = await assertSucceeds(addDoc(collection(admin, 'clubs/club-a/events'), event))
    await assertSucceeds(updateDoc(doc(secondAdmin, `clubs/club-a/events/${eventRef.id}`), {
      notes: 'Updated by another admin',
      updatedAt: serverTimestamp(),
    }))
    await assertSucceeds(updateDoc(doc(admin, `clubs/club-a/events/${eventRef.id}`), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    }))
    await assertSucceeds(getDoc(doc(member, `clubs/club-a/events/${eventRef.id}`)))
    await assertFails(updateDoc(doc(member, `clubs/club-a/events/${eventRef.id}`), {
      status: 'scheduled',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(deleteDoc(doc(member, `clubs/club-a/events/${eventRef.id}`)))
    await assertFails(addDoc(collection(member, 'clubs/club-a/events'), {
      ...event,
      createdBy: 'member-a',
    }))
    await assertFails(addDoc(collection(admin, 'clubs/club-a/events'), {
      ...event,
      title: 'Invalid time range',
      endsAt: Timestamp.fromDate(new Date('2026-06-01T11:00:00.000Z')),
    }))
  })

  it('allows members to add reusable book metadata and suggested recommendations only', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const book = {
      title: 'Synthetic Test Book',
      authors: ['Sample Author'],
      provider: 'manual',
      createdBy: 'member-a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }

    await assertSucceeds(addDoc(collection(member, 'clubs/club-a/books'), book))
    const recommendationRef = await assertSucceeds(addDoc(collection(member, 'clubs/club-a/recommendations'), {
      bookId: 'synthetic-book-id',
      recommendedBy: 'member-a',
      note: 'Synthetic test suggestion',
      status: 'suggested',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }))
    const admin = testEnv.authenticatedContext('admin-a').firestore()
    const adminRecommendation = doc(admin, `clubs/club-a/recommendations/${recommendationRef.id}`)
    await assertSucceeds(updateDoc(adminRecommendation, {
      status: 'shortlisted',
      statusUpdatedBy: 'admin-a',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(updateDoc(recommendationRef, { status: 'chosen', updatedAt: serverTimestamp() }))
    await assertFails(addDoc(collection(member, 'clubs/club-a/recommendations'), {
      bookId: 'synthetic-book-id',
      recommendedBy: 'member-a',
      status: 'chosen',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }))
  })

  it('allows admins, but not members, to add official reading-history entries', async () => {
    const admin = testEnv.authenticatedContext('admin-a').firestore()
    const member = testEnv.authenticatedContext('member-a').firestore()
    const entry = {
      bookId: 'synthetic-book-id',
      addedBy: 'admin-a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }

    await assertSucceeds(addDoc(collection(admin, 'clubs/club-a/readingHistory'), entry))
    await assertFails(addDoc(collection(member, 'clubs/club-a/readingHistory'), {
      ...entry,
      addedBy: 'member-a',
    }))
  })

  it('keeps book corrections and recommendation edits scoped and role-checked', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const admin = testEnv.authenticatedContext('admin-a').firestore()
    const outsider = testEnv.authenticatedContext('member-b').firestore()

    const bookRef = await assertSucceeds(addDoc(collection(member, 'clubs/club-a/books'), {
      title: 'Synthetic Catalog Book',
      authors: ['Sample Author'],
      provider: 'manual',
      createdBy: 'member-a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }))
    const bookPath = `clubs/club-a/books/${bookRef.id}`
    await assertSucceeds(updateDoc(doc(member, bookPath), {
      title: 'Synthetic Catalog Book, Corrected',
      updatedAt: serverTimestamp(),
    }))
    await assertSucceeds(updateDoc(doc(admin, bookPath), {
      publisher: 'Synthetic Publisher',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(updateDoc(doc(outsider, bookPath), {
      title: 'Cross-club correction',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(updateDoc(doc(member, bookPath), {
      createdBy: 'admin-a',
      updatedAt: serverTimestamp(),
    }))

    const recommendationRef = await assertSucceeds(addDoc(collection(member, 'clubs/club-a/recommendations'), {
      bookId: bookRef.id,
      recommendedBy: 'member-a',
      note: 'Initial synthetic note',
      status: 'suggested',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }))
    const recommendationPath = `clubs/club-a/recommendations/${recommendationRef.id}`
    await assertSucceeds(updateDoc(doc(member, recommendationPath), {
      note: 'Updated synthetic note',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(updateDoc(doc(member, recommendationPath), {
      status: 'chosen',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(updateDoc(doc(outsider, recommendationPath), {
      note: 'Cross-club note',
      updatedAt: serverTimestamp(),
    }))
    await assertSucceeds(updateDoc(doc(admin, recommendationPath), {
      status: 'shortlisted',
      statusUpdatedBy: 'admin-a',
      updatedAt: serverTimestamp(),
    }))

    const entryRef = await assertSucceeds(addDoc(collection(admin, 'clubs/club-a/readingHistory'), {
      bookId: bookRef.id,
      addedBy: 'admin-a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }))
    const entryPath = `clubs/club-a/readingHistory/${entryRef.id}`
    await assertSucceeds(updateDoc(doc(admin, entryPath), {
      clubNotes: 'Synthetic club note',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(updateDoc(doc(member, entryPath), {
      clubNotes: 'Member correction',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(updateDoc(doc(admin, entryPath), {
      addedBy: 'member-a',
      updatedAt: serverTimestamp(),
    }))
  })

  it('prevents clients from creating clubs, assigning memberships, or changing invitation records', async () => {
    const owner = testEnv.authenticatedContext('owner-a').firestore()

    await assertFails(addDoc(collection(owner, 'clubs'), { name: 'Client-forged club' }))
    await assertFails(updateDoc(doc(owner, 'clubs/club-a/members/owner-a'), {
      role: 'member',
      profileUpdatedAt: serverTimestamp(),
    }))
    await assertFails(addDoc(collection(owner, 'clubs/club-a/invitations'), { tokenHash: 'forged' }))
  })

  it('keeps account membership indexes private and server-managed', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const otherMember = testEnv.authenticatedContext('admin-a').firestore()
    const membershipIndex = doc(member, 'users/member-a/clubMemberships/club-a')

    await assertSucceeds(getDoc(membershipIndex))
    await assertFails(getDoc(doc(otherMember, 'users/member-a/clubMemberships/club-a')))
    await assertFails(updateDoc(membershipIndex, { role: 'owner' }))
  })

  it('keeps archived-club indexes private and server-managed', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const otherMember = testEnv.authenticatedContext('admin-a').firestore()
    const archivedIndex = doc(member, 'users/member-a/archivedClubs/archived-a')

    await assertSucceeds(getDoc(archivedIndex))
    await assertFails(getDoc(doc(otherMember, 'users/member-a/archivedClubs/archived-a')))
    await assertFails(updateDoc(archivedIndex, { clubName: 'Forged name' }))
  })

  it('keeps account profiles readable only by their owner and server-managed', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const otherMember = testEnv.authenticatedContext('admin-a').firestore()
    const ownUser = doc(member, 'users/member-a')

    await assertSucceeds(getDoc(ownUser))
    await assertFails(setDoc(doc(member, 'users/new-account'), {
      displayName: 'New account',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }))
    await assertFails(getDoc(doc(otherMember, 'users/member-a')))
    await assertFails(updateDoc(doc(otherMember, 'users/member-a'), {
      displayName: 'Unauthorized update',
      updatedAt: serverTimestamp(),
    }))
  })

  it('keeps unused private-profile storage closed for every role', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const admin = testEnv.authenticatedContext('admin-a').firestore()
    const privateProfile = doc(member, 'clubs/club-a/memberPrivate/member-a')

    await assertFails(setDoc(privateProfile, {
      giftPreferences: 'Synthetic test preference',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(getDoc(privateProfile))
    await assertFails(getDoc(doc(admin, 'clubs/club-a/memberPrivate/member-a')))
  })
})
