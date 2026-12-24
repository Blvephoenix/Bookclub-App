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
  deleteField,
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
      setDocSafe(firestore, 'clubs/club-a/polls/poll-open', pollRecord('open')),
      setDocSafe(firestore, 'clubs/club-a/polls/poll-closed', pollRecord('closed')),
      setDocSafe(firestore, 'clubs/club-a/polls/poll-closed/votes/member-a', { bookId: 'book-1', updatedAt: fixedDate }),
      setDocSafe(firestore, 'clubs/club-a/exchanges/exchange-open', exchangeRecord('signup')),
      setDocSafe(firestore, 'clubs/club-a/exchanges/exchange-drawn', { ...exchangeRecord('drawn'), drawnAt: fixedDate }),
      setDocSafe(firestore, 'clubs/club-a/exchanges/exchange-drawn/participants/member-a', {
        wishNote: '',
        joinedAt: fixedDate,
        updatedAt: fixedDate,
      }),
      setDocSafe(firestore, 'clubs/club-a/exchanges/exchange-drawn/assignments/member-a', {
        recipientUid: 'admin-a',
        createdAt: fixedDate,
      }),
      setDocSafe(firestore, 'clubs/club-a/exchanges/exchange-drawn/assignments/admin-a', {
        recipientUid: 'member-a',
        createdAt: fixedDate,
      }),
      setDocSafe(firestore, 'clubs/club-a/usage/2026-06', { aiCount: 3, updatedAt: fixedDate }),
      setDocSafe(firestore, 'clubs/club-a/private/billing', { stripeCustomerId: 'cus_synthetic' }),
    ])
  })
}

function pollRecord(status: 'open' | 'closed') {
  return {
    title: 'Synthetic poll',
    bookIds: ['book-1', 'book-2'],
    status,
    createdBy: 'admin-a',
    createdAt: fixedDate,
    updatedAt: fixedDate,
  }
}

function exchangeRecord(status: 'signup' | 'drawn') {
  return {
    name: 'Synthetic gift exchange',
    budget: '$20',
    exchangeDate: 'Dec 18 meeting',
    notes: '',
    status,
    createdBy: 'admin-a',
    createdAt: fixedDate,
    updatedAt: fixedDate,
  }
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

  it('validates the gift-friendly profile fields a member can add to their own profile', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const ownProfile = doc(member, 'clubs/club-a/members/member-a')

    await assertSucceeds(updateDoc(ownProfile, {
      birthdayMonth: 2,
      birthdayDay: 29,
      favoriteTreats: ['Shortbread'],
      favoriteDrinks: ['Earl Grey tea'],
      favoriteStores: ['Synthetic Bookshop'],
      wishlist: ['Reading light'],
      giftAvoid: ['Peanuts'],
      emailReminders: false,
      profileUpdatedAt: serverTimestamp(),
    }))
    await assertSucceeds(updateDoc(ownProfile, {
      birthdayMonth: deleteField(),
      birthdayDay: deleteField(),
      profileUpdatedAt: serverTimestamp(),
    }))
    await assertFails(updateDoc(ownProfile, { birthdayMonth: 13, birthdayDay: 1, profileUpdatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ownProfile, { birthdayMonth: 0, birthdayDay: 1, profileUpdatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ownProfile, { birthdayMonth: 4, birthdayDay: 31, profileUpdatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ownProfile, { birthdayMonth: 5, birthdayDay: 32, profileUpdatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ownProfile, { birthdayMonth: 5, birthdayDay: 1.5, profileUpdatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ownProfile, { birthdayMonth: 5, profileUpdatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ownProfile, { birthdayDay: 5, profileUpdatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ownProfile, { birthdayYear: 1950, profileUpdatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ownProfile, { wishlist: 'not a list', profileUpdatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ownProfile, {
      wishlist: Array.from({ length: 31 }, (_, index) => `Item ${index}`),
      profileUpdatedAt: serverTimestamp(),
    }))
    await assertFails(updateDoc(ownProfile, {
      giftAvoid: Array.from({ length: 21 }, (_, index) => `Item ${index}`),
      profileUpdatedAt: serverTimestamp(),
    }))
    await assertFails(updateDoc(ownProfile, { emailReminders: 'no', profileUpdatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(member, 'clubs/club-a/members/admin-a'), {
      wishlist: ['Written by someone else'],
      profileUpdatedAt: serverTimestamp(),
    }))
  })

  it('lets admins record the book, recap, and bring note on an event with size limits', async () => {
    const admin = testEnv.authenticatedContext('admin-a').firestore()
    const member = testEnv.authenticatedContext('member-a').firestore()
    const eventPath = 'clubs/club-a/events/event-a'

    await assertSucceeds(updateDoc(doc(admin, eventPath), {
      bookId: 'book-1',
      recap: 'We had a lovely synthetic discussion.',
      bringNote: 'A dessert to share',
      hostUid: 'member-a',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(updateDoc(doc(admin, eventPath), { recap: 'x'.repeat(6001), updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(admin, eventPath), { bringNote: 'x'.repeat(501), updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(admin, eventPath), { bookId: 42, updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(member, eventPath), { recap: 'Member recap', updatedAt: serverTimestamp() }))
  })

  it('lets each member RSVP only for themself', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const admin = testEnv.authenticatedContext('admin-a').firestore()
    const outsider = testEnv.authenticatedContext('member-b').firestore()
    const removed = testEnv.authenticatedContext('removed-a').firestore()
    const ownRsvp = doc(member, 'clubs/club-a/events/event-a/rsvps/member-a')

    await assertSucceeds(setDoc(ownRsvp, { status: 'going', bringing: 'Lemon bars', updatedAt: serverTimestamp() }))
    await assertSucceeds(updateDoc(ownRsvp, { status: 'maybe', updatedAt: serverTimestamp() }))
    await assertSucceeds(getDoc(doc(admin, 'clubs/club-a/events/event-a/rsvps/member-a')))
    await assertSucceeds(getDocs(collection(admin, 'clubs/club-a/events/event-a/rsvps')))
    await assertFails(getDocs(collection(outsider, 'clubs/club-a/events/event-a/rsvps')))

    await assertFails(setDoc(doc(member, 'clubs/club-a/events/event-a/rsvps/admin-a'), {
      status: 'going',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(setDoc(doc(admin, 'clubs/club-a/events/event-a/rsvps/member-a'), {
      status: 'no',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(deleteDoc(doc(admin, 'clubs/club-a/events/event-a/rsvps/member-a')))
    await assertFails(setDoc(ownRsvp, { status: 'definitely', updatedAt: serverTimestamp() }))
    await assertFails(setDoc(ownRsvp, { status: 'going', bringing: 'x'.repeat(121), updatedAt: serverTimestamp() }))
    await assertFails(setDoc(ownRsvp, { status: 'going', updatedAt: fixedDate }))
    await assertFails(setDoc(ownRsvp, { status: 'going', plusOnes: 3, updatedAt: serverTimestamp() }))
    await assertFails(setDoc(doc(member, 'clubs/club-a/events/missing-event/rsvps/member-a'), {
      status: 'going',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(setDoc(doc(outsider, 'clubs/club-a/events/event-a/rsvps/member-b'), {
      status: 'going',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(setDoc(doc(removed, 'clubs/club-a/events/event-a/rsvps/removed-a'), {
      status: 'going',
      updatedAt: serverTimestamp(),
    }))
    await assertSucceeds(deleteDoc(ownRsvp))
  })

  it('keeps book ratings one per member per book', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const admin = testEnv.authenticatedContext('admin-a').firestore()
    const otherMember = testEnv.authenticatedContext('multi-user').firestore()
    const outsider = testEnv.authenticatedContext('member-b').firestore()
    const review = { bookId: 'book-1', uid: 'member-a', rating: 4, text: 'A synthetic delight.', updatedAt: serverTimestamp() }
    const ownReview = doc(member, 'clubs/club-a/reviews/book-1_member-a')

    await assertSucceeds(setDoc(ownReview, review))
    await assertSucceeds(updateDoc(ownReview, { rating: 5, updatedAt: serverTimestamp() }))
    await assertSucceeds(getDocs(collection(otherMember, 'clubs/club-a/reviews')))
    await assertFails(getDoc(doc(outsider, 'clubs/club-a/reviews/book-1_member-a')))

    await assertFails(setDoc(doc(member, 'clubs/club-a/reviews/some-other-id'), review))
    await assertFails(setDoc(doc(member, 'clubs/club-a/reviews/book-2_member-a'), review))
    await assertFails(setDoc(doc(member, 'clubs/club-a/reviews/book-1_admin-a'), { ...review, uid: 'admin-a' }))
    await assertFails(updateDoc(ownReview, { bookId: 'book-2', updatedAt: serverTimestamp() }))
    await assertFails(setDoc(ownReview, { ...review, rating: 6 }))
    await assertFails(setDoc(ownReview, { ...review, rating: 0 }))
    await assertFails(setDoc(ownReview, { ...review, rating: 4.5 }))
    await assertFails(setDoc(ownReview, { ...review, text: 'x'.repeat(281) }))
    await assertFails(updateDoc(doc(admin, 'clubs/club-a/reviews/book-1_member-a'), { rating: 1, updatedAt: serverTimestamp() }))
    await assertFails(deleteDoc(doc(otherMember, 'clubs/club-a/reviews/book-1_member-a')))
    await assertSucceeds(deleteDoc(doc(admin, 'clubs/club-a/reviews/book-1_member-a')))

    await assertSucceeds(setDoc(ownReview, { bookId: 'book-1', uid: 'member-a', rating: 3, updatedAt: serverTimestamp() }))
    await assertSucceeds(deleteDoc(ownReview))
  })

  it('lets admins run polls and members only read them', async () => {
    const admin = testEnv.authenticatedContext('admin-a').firestore()
    const secondAdmin = testEnv.authenticatedContext('admin-b').firestore()
    const member = testEnv.authenticatedContext('member-a').firestore()
    const poll = {
      title: 'What should we read next?',
      bookIds: ['book-1', 'book-2', 'book-3'],
      status: 'open',
      createdBy: 'admin-a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }

    const pollRef = await assertSucceeds(addDoc(collection(admin, 'clubs/club-a/polls'), poll))
    const pollPath = `clubs/club-a/polls/${pollRef.id}`
    await assertSucceeds(getDoc(doc(member, pollPath)))
    await assertSucceeds(updateDoc(doc(secondAdmin, pollPath), {
      status: 'closed',
      winnerBookId: 'book-2',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(updateDoc(doc(admin, pollPath), { winnerBookId: 'not-in-poll', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(admin, pollPath), { createdBy: 'admin-b', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(admin, pollPath), { status: 'archived', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(member, pollPath), { status: 'open', updatedAt: serverTimestamp() }))
    await assertFails(deleteDoc(doc(member, pollPath)))

    await assertFails(addDoc(collection(member, 'clubs/club-a/polls'), { ...poll, createdBy: 'member-a' }))
    await assertFails(addDoc(collection(admin, 'clubs/club-a/polls'), { ...poll, createdBy: 'admin-b' }))
    await assertFails(addDoc(collection(admin, 'clubs/club-a/polls'), { ...poll, bookIds: ['book-1'] }))
    await assertFails(addDoc(collection(admin, 'clubs/club-a/polls'), {
      ...poll,
      bookIds: Array.from({ length: 9 }, (_, index) => `book-${index}`),
    }))
    await assertFails(addDoc(collection(admin, 'clubs/club-a/polls'), { ...poll, bookIds: ['book-1', 7] }))
    await assertFails(addDoc(collection(admin, 'clubs/club-a/polls'), { ...poll, title: '' }))
    await assertFails(addDoc(collection(admin, 'clubs/club-a/polls'), { ...poll, title: 'x'.repeat(121) }))
    await assertSucceeds(deleteDoc(doc(admin, pollPath)))
  })

  it('lets members vote only for themself, only while a poll is open, and only for a listed book', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const admin = testEnv.authenticatedContext('admin-a').firestore()
    const outsider = testEnv.authenticatedContext('member-b').firestore()
    const ownVote = doc(member, 'clubs/club-a/polls/poll-open/votes/member-a')

    await assertSucceeds(setDoc(ownVote, { bookId: 'book-1', updatedAt: serverTimestamp() }))
    await assertSucceeds(setDoc(ownVote, { bookId: 'book-2', updatedAt: serverTimestamp() }))
    await assertSucceeds(getDocs(collection(admin, 'clubs/club-a/polls/poll-open/votes')))
    await assertFails(getDocs(collection(outsider, 'clubs/club-a/polls/poll-open/votes')))

    await assertFails(setDoc(ownVote, { bookId: 'book-not-listed', updatedAt: serverTimestamp() }))
    await assertFails(setDoc(ownVote, { bookId: 'book-1', weight: 5, updatedAt: serverTimestamp() }))
    await assertFails(setDoc(ownVote, { bookId: 'book-1', updatedAt: fixedDate }))
    await assertFails(setDoc(doc(member, 'clubs/club-a/polls/poll-open/votes/admin-a'), {
      bookId: 'book-1',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(setDoc(doc(admin, 'clubs/club-a/polls/poll-open/votes/member-a'), {
      bookId: 'book-1',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(deleteDoc(doc(admin, 'clubs/club-a/polls/poll-open/votes/member-a')))
    await assertFails(setDoc(doc(member, 'clubs/club-a/polls/missing-poll/votes/member-a'), {
      bookId: 'book-1',
      updatedAt: serverTimestamp(),
    }))
    await assertFails(setDoc(doc(outsider, 'clubs/club-a/polls/poll-open/votes/member-b'), {
      bookId: 'book-1',
      updatedAt: serverTimestamp(),
    }))

    const closedVote = doc(member, 'clubs/club-a/polls/poll-closed/votes/member-a')
    await assertFails(setDoc(closedVote, { bookId: 'book-2', updatedAt: serverTimestamp() }))
    await assertFails(deleteDoc(closedVote))
    await assertFails(setDoc(doc(admin, 'clubs/club-a/polls/poll-closed/votes/admin-a'), {
      bookId: 'book-1',
      updatedAt: serverTimestamp(),
    }))
    await assertSucceeds(getDoc(closedVote))
    await assertSucceeds(deleteDoc(ownVote))
  })

  it('lets admins set up a gift exchange but never draw names from the app', async () => {
    const admin = testEnv.authenticatedContext('admin-a').firestore()
    const member = testEnv.authenticatedContext('member-a').firestore()
    const exchange = {
      name: 'Christmas gift exchange',
      budget: 'About $20',
      exchangeDate: 'Dec 18 meeting',
      notes: 'Wrap it and bring it along.',
      status: 'signup',
      createdBy: 'admin-a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }

    const exchangeRef = await assertSucceeds(addDoc(collection(admin, 'clubs/club-a/exchanges'), exchange))
    const exchangePath = `clubs/club-a/exchanges/${exchangeRef.id}`
    await assertSucceeds(getDoc(doc(member, exchangePath)))
    await assertSucceeds(updateDoc(doc(admin, exchangePath), { budget: '$25', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(admin, exchangePath), { status: 'drawn', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(admin, exchangePath), { drawnAt: serverTimestamp(), updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(admin, exchangePath), {
      status: 'drawn',
      drawnAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }))
    await assertFails(updateDoc(doc(admin, exchangePath), { createdBy: 'admin-b', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(admin, exchangePath), { name: 'x'.repeat(81), updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(member, exchangePath), { budget: '$100', updatedAt: serverTimestamp() }))
    await assertFails(deleteDoc(doc(member, exchangePath)))

    await assertFails(addDoc(collection(admin, 'clubs/club-a/exchanges'), { ...exchange, status: 'drawn' }))
    await assertFails(addDoc(collection(admin, 'clubs/club-a/exchanges'), { ...exchange, drawnAt: serverTimestamp() }))
    await assertFails(addDoc(collection(admin, 'clubs/club-a/exchanges'), { ...exchange, name: '' }))
    await assertFails(addDoc(collection(member, 'clubs/club-a/exchanges'), { ...exchange, createdBy: 'member-a' }))

    const drawnPath = 'clubs/club-a/exchanges/exchange-drawn'
    await assertFails(updateDoc(doc(admin, drawnPath), { notes: 'Edited after the draw', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(admin, drawnPath), { status: 'signup', updatedAt: serverTimestamp() }))
    await assertSucceeds(deleteDoc(doc(admin, drawnPath)))
    await assertSucceeds(deleteDoc(doc(admin, exchangePath)))
  })

  it('lets members join and leave an exchange only for themself and only before the draw', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const admin = testEnv.authenticatedContext('admin-a').firestore()
    const outsider = testEnv.authenticatedContext('member-b').firestore()
    const participant = { wishNote: 'I love mysteries and tea.', joinedAt: serverTimestamp(), updatedAt: serverTimestamp() }
    const ownEntry = doc(member, 'clubs/club-a/exchanges/exchange-open/participants/member-a')

    await assertSucceeds(setDoc(ownEntry, participant))
    await assertSucceeds(updateDoc(ownEntry, { wishNote: 'Anything cozy.', updatedAt: serverTimestamp() }))
    await assertSucceeds(getDocs(collection(admin, 'clubs/club-a/exchanges/exchange-open/participants')))
    await assertFails(getDocs(collection(outsider, 'clubs/club-a/exchanges/exchange-open/participants')))
    await assertFails(updateDoc(ownEntry, { joinedAt: serverTimestamp(), updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ownEntry, { wishNote: 'x'.repeat(501), updatedAt: serverTimestamp() }))
    await assertFails(setDoc(doc(member, 'clubs/club-a/exchanges/exchange-open/participants/admin-a'), participant))
    await assertFails(setDoc(doc(admin, 'clubs/club-a/exchanges/exchange-open/participants/member-a'), participant))
    await assertFails(deleteDoc(doc(admin, 'clubs/club-a/exchanges/exchange-open/participants/member-a')))
    await assertFails(setDoc(doc(outsider, 'clubs/club-a/exchanges/exchange-open/participants/member-b'), participant))
    await assertFails(setDoc(doc(member, 'clubs/club-a/exchanges/missing-exchange/participants/member-a'), participant))
    await assertSucceeds(deleteDoc(ownEntry))

    const drawnEntry = doc(member, 'clubs/club-a/exchanges/exchange-drawn/participants/member-a')
    await assertSucceeds(updateDoc(drawnEntry, { wishNote: 'Updated after the draw.', updatedAt: serverTimestamp() }))
    await assertFails(deleteDoc(drawnEntry))
    await assertFails(setDoc(doc(admin, 'clubs/club-a/exchanges/exchange-drawn/participants/admin-a'), participant))
  })

  it('keeps each gift assignment secret to its giver and server-written', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const admin = testEnv.authenticatedContext('admin-a').firestore()
    const owner = testEnv.authenticatedContext('owner-a').firestore()
    const outsider = testEnv.authenticatedContext('member-b').firestore()
    const assignments = 'clubs/club-a/exchanges/exchange-drawn/assignments'

    await assertSucceeds(getDoc(doc(member, `${assignments}/member-a`)))
    await assertSucceeds(getDoc(doc(admin, `${assignments}/admin-a`)))
    await assertFails(getDoc(doc(member, `${assignments}/admin-a`)))
    await assertFails(getDoc(doc(admin, `${assignments}/member-a`)))
    await assertFails(getDoc(doc(owner, `${assignments}/member-a`)))
    await assertFails(getDoc(doc(outsider, `${assignments}/member-a`)))
    await assertFails(getDocs(collection(admin, assignments)))
    await assertFails(getDocs(collection(owner, assignments)))
    await assertFails(getDocs(collection(member, assignments)))
    await assertFails(setDoc(doc(member, `${assignments}/member-a`), { recipientUid: 'owner-a', createdAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(member, `${assignments}/member-a`), { recipientUid: 'owner-a' }))
    await assertFails(deleteDoc(doc(admin, `${assignments}/admin-a`)))
    await assertFails(setDoc(doc(admin, 'clubs/club-a/exchanges/exchange-open/assignments/admin-a'), {
      recipientUid: 'member-a',
      createdAt: serverTimestamp(),
    }))
  })

  it('keeps AI usage read-only and billing details closed to every role', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const owner = testEnv.authenticatedContext('owner-a').firestore()
    const outsider = testEnv.authenticatedContext('member-b').firestore()

    await assertSucceeds(getDoc(doc(member, 'clubs/club-a/usage/2026-06')))
    await assertFails(getDoc(doc(outsider, 'clubs/club-a/usage/2026-06')))
    await assertFails(setDoc(doc(member, 'clubs/club-a/usage/2026-06'), { aiCount: 0, updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(owner, 'clubs/club-a/usage/2026-06'), { aiCount: 0 }))
    await assertFails(setDoc(doc(owner, 'clubs/club-a/usage/2026-07'), { aiCount: 0, updatedAt: serverTimestamp() }))
    await assertFails(deleteDoc(doc(owner, 'clubs/club-a/usage/2026-06')))

    await assertFails(getDoc(doc(member, 'clubs/club-a/private/billing')))
    await assertFails(getDoc(doc(owner, 'clubs/club-a/private/billing')))
    await assertFails(getDocs(collection(owner, 'clubs/club-a/private')))
    await assertFails(setDoc(doc(owner, 'clubs/club-a/private/billing'), { stripeCustomerId: 'cus_forged' }))
    await assertFails(updateDoc(doc(owner, 'clubs/club-a'), { plan: 'pro', planSource: 'gift' }))
    await assertFails(setDoc(doc(owner, 'mail/forged'), { to: ['someone@example.test'], message: { subject: 'x', text: 'x', html: 'x' } }))
    await assertFails(getDoc(doc(owner, 'reminderLog/club-a_event-a')))
  })

  it('keeps removal records and AI safety counters out of reach, even for the person they are about', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    for (const path of ['users/member-a/removedFrom/club-a', 'users/member-a/rateLimits/ai', 'aiDailyUsage/2026-12-24']) {
      await assertFails(getDoc(doc(member, path)))
      await assertFails(setDoc(doc(member, path), { count: 0 }))
      await assertFails(deleteDoc(doc(member, path)))
    }
  })

  it('lets members comment on real books and gatherings, as themselves only', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const owner = testEnv.authenticatedContext('owner-a').firestore()
    const outsider = testEnv.authenticatedContext('member-b').firestore()
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'clubs/club-a/books/talked-about'), { title: 'Synthetic' })
    })
    const comments = 'clubs/club-a/comments'
    const valid = { target: 'books/talked-about', uid: 'member-a', text: 'Loved it', createdAt: serverTimestamp() }
    await assertSucceeds(setDoc(doc(member, comments, 'one'), valid))
    await assertSucceeds(setDoc(doc(member, comments, 'two'), { ...valid, spoiler: true }))
    await assertSucceeds(getDocs(query(collection(owner, comments), where('target', '==', 'books/talked-about'))))
    await assertFails(getDocs(query(collection(outsider, comments), where('target', '==', 'books/talked-about'))))
    await assertFails(setDoc(doc(outsider, comments, 'x'), { ...valid, uid: 'member-b' }))
    for (const bad of [
      { uid: 'owner-a' }, { text: '' }, { text: 'x'.repeat(2001) }, { target: 'books/no-such-book' }, { target: 'members/member-a' },
      { target: 'books/talked-about/extra' }, { createdAt: Timestamp.fromMillis(0) }, { editedAt: serverTimestamp() }, { spoiler: 'yes' }, { extra: 1 },
    ]) await assertFails(setDoc(doc(member, comments, 'bad'), { ...valid, ...bad }))
    await assertSucceeds(updateDoc(doc(member, comments, 'one'), { text: 'Really loved it', spoiler: false, editedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(member, comments, 'one'), { target: 'books/other', editedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(owner, comments, 'one'), { text: 'Changed by someone else', spoiler: false, editedAt: serverTimestamp() }))
    await assertSucceeds(deleteDoc(doc(owner, comments, 'one')))
    await assertSucceeds(deleteDoc(doc(member, comments, 'two')))
  })

  it('lets organizers ask for dates and members answer only for themselves while it is open', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const owner = testEnv.authenticatedContext('owner-a').firestore()
    const outsider = testEnv.authenticatedContext('member-b').firestore()
    const path = 'clubs/club-a/datePolls/when'
    const dates = [Timestamp.fromMillis(1_900_000_000_000), Timestamp.fromMillis(1_900_100_000_000)]
    const valid = { title: 'Next chat', options: dates, timezone: 'UTC', status: 'open', createdBy: 'owner-a', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }
    await assertFails(setDoc(doc(member, path), { ...valid, createdBy: 'member-a' }))
    for (const bad of [{ options: [dates[0]] }, { options: ['tomorrow', 'later'] }, { options: Array(9).fill(dates[0]) }, { status: 'closed' }, { title: '' }]) {
      await assertFails(setDoc(doc(owner, path), { ...valid, ...bad }))
    }
    await assertSucceeds(setDoc(doc(owner, path), valid))
    await assertSucceeds(setDoc(doc(member, `${path}/answers/member-a`), { picks: [0, 1], updatedAt: serverTimestamp() }))
    await assertSucceeds(setDoc(doc(member, `${path}/answers/member-a`), { picks: [], updatedAt: serverTimestamp() }))
    await assertFails(setDoc(doc(member, `${path}/answers/owner-a`), { picks: [0], updatedAt: serverTimestamp() }))
    await assertFails(setDoc(doc(member, `${path}/answers/member-a`), { picks: [9], updatedAt: serverTimestamp() }))
    await assertFails(setDoc(doc(outsider, `${path}/answers/member-b`), { picks: [0], updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(owner, path), { options: [...dates].reverse(), updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(owner, path), { status: 'closed', chosen: 5, updatedAt: serverTimestamp() }))
    await assertSucceeds(updateDoc(doc(owner, path), { status: 'closed', chosen: 1, updatedAt: serverTimestamp() }))
    await assertFails(setDoc(doc(member, `${path}/answers/member-a`), { picks: [1], updatedAt: serverTimestamp() }))
  })

  it('keeps email settings and counters private, and lets members choose their own emails', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    for (const path of ['users/member-a/private/email', 'emailDailyUsage/2026-12-24', 'digestLog/club-a_2026-12-24', 'clubs/club-a/private/emailNotices']) {
      await assertFails(getDoc(doc(member, path)))
      await assertFails(setDoc(doc(member, path), { count: 0 }))
    }
    await assertSucceeds(updateDoc(doc(member, 'clubs/club-a/members/member-a'), { emailUpdates: false, profileUpdatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(member, 'clubs/club-a/members/member-a'), { emailUpdates: 'no', profileUpdatedAt: serverTimestamp() }))
  })

  it('hides gift plans from the person they are about, even when that is the owner', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const owner = testEnv.authenticatedContext('owner-a').firestore()
    const outsider = testEnv.authenticatedContext('member-b').firestore()
    const aboutOwner = 'clubs/club-a/gifting/owner-a/notes'
    const aboutMember = 'clubs/club-a/gifting/member-a/notes'
    const plan = { uid: 'member-a', text: 'I have the reading lamp', getting: true, item: 'Reading lamp', createdAt: serverTimestamp() }

    await assertSucceeds(setDoc(doc(member, aboutOwner, 'lamp'), plan))
    await assertSucceeds(getDocs(collection(member, aboutOwner)))
    await assertFails(getDocs(collection(owner, aboutOwner)))
    await assertFails(getDoc(doc(owner, aboutOwner, 'lamp')))
    await assertFails(deleteDoc(doc(owner, aboutOwner, 'lamp')))
    await assertFails(getDocs(collection(outsider, aboutOwner)))
    await assertFails(getDocs(collection(member, aboutMember)))
    await assertFails(setDoc(doc(member, aboutMember, 'self'), plan))

    await assertSucceeds(updateDoc(doc(member, aboutOwner, 'lamp'), { given: true, editedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(member, aboutOwner, 'lamp'), { uid: 'owner-a', editedAt: serverTimestamp() }))
    for (const bad of [{ uid: 'owner-a' }, { text: '' }, { text: 'x'.repeat(301) }, { getting: 'yes' }, { extra: true }]) {
      await assertFails(setDoc(doc(member, aboutOwner, 'bad'), { ...plan, ...bad }))
    }
    await assertFails(setDoc(doc(member, 'clubs/club-a/gifting/nobody/notes/x'), plan))
    await assertSucceeds(setDoc(doc(owner, aboutMember, 'socks'), { ...plan, uid: 'owner-a', text: 'Socks', getting: false }))
    await assertFails(getDoc(doc(member, aboutMember, 'socks')))
  })

  it('lets organizers keep pages for people without an account, visible only to the club', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const owner = testEnv.authenticatedContext('owner-a').firestore()
    const outsider = testEnv.authenticatedContext('member-b').firestore()
    const path = 'clubs/club-a/people/ruth'
    const ruth = { displayName: 'Ruth', birthdayMonth: 3, birthdayDay: 4, favoriteTreats: ['Fudge'], addedBy: 'owner-a', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }
    await assertFails(setDoc(doc(member, path), { ...ruth, addedBy: 'member-a' }))
    for (const bad of [{ displayName: '' }, { birthdayMonth: 2, birthdayDay: 30 }, { role: 'owner' }, { addedBy: 'member-a' }]) await assertFails(setDoc(doc(owner, path), { ...ruth, ...bad }))
    await assertSucceeds(setDoc(doc(owner, path), ruth))
    await assertSucceeds(getDoc(doc(member, path)))
    await assertFails(getDoc(doc(outsider, path)))
    await assertFails(updateDoc(doc(member, path), { about: 'Edited', updatedAt: serverTimestamp() }))
    await assertSucceeds(setDoc(doc(member, 'clubs/club-a/gifting/ruth/notes/one'), { uid: 'member-a', text: 'Fudge', getting: true, createdAt: serverTimestamp() }))
    await assertSucceeds(deleteDoc(doc(owner, path)))
  })

  it('lets only organizers keep couples apart, and only before names are drawn', async () => {
    const member = testEnv.authenticatedContext('member-a').firestore()
    const owner = testEnv.authenticatedContext('owner-a').firestore()
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'clubs/club-a/exchanges/open-one'), { status: 'signup' })
      await setDoc(doc(context.firestore(), 'clubs/club-a/exchanges/drawn-one'), { status: 'drawn' })
    })
    const pairs = { pairs: [{ a: 'owner-a', b: 'member-a' }], updatedAt: serverTimestamp() }
    await assertSucceeds(setDoc(doc(owner, 'clubs/club-a/exchanges/open-one/settings/exclusions'), pairs))
    await assertFails(setDoc(doc(owner, 'clubs/club-a/exchanges/drawn-one/settings/exclusions'), pairs))
    await assertFails(setDoc(doc(owner, 'clubs/club-a/exchanges/open-one/settings/other'), pairs))
    await assertFails(getDoc(doc(member, 'clubs/club-a/exchanges/open-one/settings/exclusions')))
    await assertFails(setDoc(doc(member, 'clubs/club-a/exchanges/open-one/settings/exclusions'), pairs))
  })
})
