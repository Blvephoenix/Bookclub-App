import { FieldPath, GrpcStatus, Timestamp } from 'firebase-admin/firestore'
import type { DocumentData, QueryDocumentSnapshot } from 'firebase-admin/firestore'
import { logger } from 'firebase-functions'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { EMAIL_API_KEY, clean, emailClub, emailEnabled } from './email'
import { formatDay, formatStart, whereText } from './eventText'
import { db } from './shared'

const HOUR_MS = 60 * 60 * 1000
const WINDOW_START_HOURS = 20
const WINDOW_END_HOURS = 28

/** The club a record belongs to, or null when it isn't stored directly under one. */
function clubOf(snapshot: QueryDocumentSnapshot) {
  const clubRef = snapshot.ref.parent.parent
  return clubRef && clubRef.parent.id === 'clubs' && clubRef.parent.parent === null ? clubRef : null
}

/** Runs `send` once per occasion. A failed run gives the claim back so the next one can retry. */
async function once(path: string, details: DocumentData, send: () => Promise<number>) {
  const ref = db.doc(path)
  try {
    await ref.create({ ...details, createdAt: Timestamp.now() })
  } catch (cause) {
    if ((cause as { code?: number }).code === GrpcStatus.ALREADY_EXISTS) return
    throw cause
  }
  try {
    await ref.update({ sentCount: await send() })
  } catch (cause) {
    await ref.delete()
    throw cause
  }
}

async function remindForEvent(eventSnapshot: QueryDocumentSnapshot) {
  const clubRef = clubOf(eventSnapshot)
  const event = eventSnapshot.data()
  if (!clubRef || event.status !== 'scheduled' || !(event.startsAt instanceof Timestamp)) return
  const club = (await clubRef.get()).data()
  if (!club || club.status !== 'active') return

  // The start time is part of the name, so a gathering moved to another day gets a fresh reminder.
  const occasion = `${clubRef.id}_${eventSnapshot.id}_${event.startsAt.toMillis()}`
  await once(`reminderLog/${occasion}`, { clubId: clubRef.id, eventId: eventSnapshot.id, startsAt: event.startsAt }, async () => {
    const bookId = clean(event.bookId, 200)
    const [replies, book] = await Promise.all([
      eventSnapshot.ref.collection('rsvps').get(),
      bookId && !bookId.includes('/') ? clubRef.collection('books').doc(bookId).get() : null,
    ])
    const replyOf = new Map(replies.docs.map((reply) => [reply.id, reply.data()]))
    const title = clean(event.title, 120) || 'Book club gathering'
    const details: Array<[string, string]> = [['When', formatStart(event.startsAt, event.timezone)]]
    const where = whereText(event)
    if (where) details.push(['Where', where])
    const bookTitle = clean(book?.data()?.title, 300)
    if (bookTitle) details.push(['Book', bookTitle])
    const bringNote = clean(event.bringNote, 500)
    if (bringNote) details.push(['Please bring', bringNote])
    return emailClub({
      clubId: clubRef.id,
      club,
      key: `reminder-${occasion}`,
      preference: 'emailReminders',
      build: (uid) => {
        const reply = replyOf.get(uid)
        if (reply?.status === 'no') return null
        const bringing = clean(reply?.bringing, 120)
        return {
          subject: `Reminder: ${title}, ${formatDay(event.startsAt, event.timezone)}`,
          intro: `“${title}” is coming up.`,
          details: bringing ? [...details, ['You’re bringing', bringing]] : details,
          paragraphs: [reply?.status === 'going' ? 'You said you’re going. See you there!' : reply?.status === 'maybe' ? 'You said maybe. Have you decided?' : 'You haven’t replied yet. Can you make it?'],
          path: `/events/${eventSnapshot.id}`,
          button: reply?.status === 'going' ? 'See the details' : 'Say if you’re coming',
        }
      },
    })
  })
}

export async function runEventReminders(now = Date.now()) {
  if (!emailEnabled()) return
  const upcoming = await db.collectionGroup('events')
    .where('startsAt', '>=', Timestamp.fromMillis(now + WINDOW_START_HOURS * HOUR_MS))
    .where('startsAt', '<=', Timestamp.fromMillis(now + WINDOW_END_HOURS * HOUR_MS))
    .get()
  for (const eventSnapshot of upcoming.docs) {
    try {
      await remindForEvent(eventSnapshot)
    } catch (cause) {
      logger.error('A gathering reminder could not be sent.', { eventPath: eventSnapshot.ref.path, reason: cause instanceof Error ? cause.message : 'unknown' })
    }
  }
}

/** The day before each gathering. */
export const sendEventReminders = onSchedule({ schedule: 'every 60 minutes', secrets: [EMAIL_API_KEY] }, () => runEventReminders())

type DigestComment = { uid: string; author: string; target: string; text: string; createdAt: number }

/** One email a day at most, listing what other members wrote since yesterday. */
export async function runCommentDigest(now = Date.now()) {
  if (!emailEnabled()) return
  const day = new Date(now).toISOString().slice(0, 10)
  const recent = await db.collectionGroup('comments').where('createdAt', '>=', Timestamp.fromMillis(now - 24 * HOUR_MS)).get()
  const byClub = new Map<string, QueryDocumentSnapshot[]>()
  for (const comment of recent.docs) {
    const clubRef = clubOf(comment)
    if (clubRef) byClub.set(clubRef.id, [...(byClub.get(clubRef.id) ?? []), comment])
  }
  for (const [clubId, snapshots] of byClub) {
    try {
      const clubRef = db.doc(`clubs/${clubId}`)
      const club = (await clubRef.get()).data()
      if (!club || club.status !== 'active') continue
      await once(`digestLog/${clubId}_${day}`, { clubId }, async () => {
        const targets = [...new Set(snapshots.map((entry) => clean(entry.data().target, 220)).filter((target) => /^(events|books)\/[^/]+$/.test(target)))]
        const [targetDocs, members] = await Promise.all([
          targets.length ? db.getAll(...targets.map((target) => clubRef.collection(target.split('/')[0]).doc(target.split('/')[1]))) : [],
          clubRef.collection('members').where('status', '==', 'active').select(new FieldPath('displayName')).get(),
        ])
        const titles = new Map(targetDocs.filter((entry) => entry.exists).map((entry) => [`${entry.ref.parent.id}/${entry.id}`, clean(entry.data()?.title, 120)]))
        const names = new Map(members.docs.map((member) => [member.id, clean(member.data().displayName, 80)]))
        const comments: DigestComment[] = snapshots.map((entry) => entry.data())
          .filter((data) => titles.has(data.target) && names.has(data.uid))
          .map((data) => ({
            uid: data.uid,
            author: names.get(data.uid) || 'A member',
            target: data.target,
            text: data.spoiler === true ? '(contains spoilers, so it’s hidden here)' : shorten(clean(data.text, 2000)),
            createdAt: data.createdAt.toMillis(),
          }))
          .sort((left, right) => left.createdAt - right.createdAt)
        return emailClub({
          clubId,
          club,
          key: `digest-${clubId}-${day}`,
          preference: 'emailUpdates',
          build: (uid) => {
            const others = comments.filter((comment) => comment.uid !== uid)
            if (others.length === 0) return null
            const about = [...new Set(others.map((comment) => comment.target))]
            return {
              subject: others.length === 1 ? `${others[0].author} commented on ${titles.get(others[0].target)}` : `${others.length} new comments in ${clean(club.name, 80)}`,
              intro: 'Here’s what people have been saying since yesterday.',
              paragraphs: about.slice(0, 5).map((target) => [
                `${titles.get(target)}`,
                ...others.filter((comment) => comment.target === target).slice(-4).map((comment) => `• ${comment.author}: ${comment.text}`),
              ].join('\n')),
              path: `/${about[0]}`,
              button: 'Join the conversation',
            }
          },
        })
      })
    } catch (cause) {
      logger.error('A comment digest could not be sent.', { clubId, reason: cause instanceof Error ? cause.message : 'unknown' })
    }
  }
}

function shorten(text: string): string {
  const line = text.replace(/\s+/g, ' ')
  return line.length > 160 ? `${line.slice(0, 159).trimEnd()}…` : line
}

export const sendCommentDigest = onSchedule({ schedule: '30 9 * * *', timeZone: 'America/New_York', secrets: [EMAIL_API_KEY] }, () => runCommentDigest())

const BIRTHDAY_NOTICE_DAYS = 7

/** Tells a club a week ahead that someone's birthday is coming up. The person themself is never told. */
export async function runBirthdayHeadsUp(now = Date.now()) {
  if (!emailEnabled()) return
  const date = new Date(now + BIRTHDAY_NOTICE_DAYS * 24 * HOUR_MS)
  const [year, month, day] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()]
  const days = [{ month, day }]
  // People born on February 29 are remembered on March 1 in other years.
  if (month === 3 && day === 1 && new Date(Date.UTC(year, 1, 29)).getUTCMonth() !== 1) days.push({ month: 2, day: 29 })
  const found = (await Promise.all(days.flatMap((when) => ['members', 'people'].map((group) => (
    db.collectionGroup(group).where('birthdayMonth', '==', when.month).where('birthdayDay', '==', when.day).get()
  ))))).flatMap((snapshot) => snapshot.docs)
  for (const snapshot of found) {
    const clubRef = clubOf(snapshot)
    const person = snapshot.data()
    if (!clubRef || (snapshot.ref.parent.id === 'members' && person.status !== 'active')) continue
    try {
      const club = (await clubRef.get()).data()
      if (!club || club.status !== 'active') continue
      await once(`birthdayLog/${clubRef.id}_${snapshot.id}_${year}`, { clubId: clubRef.id }, () => {
        const name = clean(person.displayName, 80) || 'A member'
        const firstName = name.split(' ')[0]
        const list = (value: unknown) => (Array.isArray(value) ? value.map((item) => clean(item, 80)).filter(Boolean).slice(0, 6).join(', ') : '')
        const details: Array<[string, string]> = [
          ['Birthday', new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(date)],
          ['Loves', [list(person.favoriteTreats), list(person.favoriteDrinks)].filter(Boolean).join(', ')],
          ['Favorite shops', list(person.favoriteStores)],
          ['Wish list', list(person.wishlist)],
        ]
        return emailClub({
          clubId: clubRef.id,
          club,
          key: `birthday-${clubRef.id}-${snapshot.id}-${year}`,
          preference: 'emailBirthdays',
          exceptUid: snapshot.id,
          build: () => ({
            subject: `${name}’s birthday is in a week`,
            intro: `${name}’s birthday is coming up. There’s still time for a card or a little something.`,
            details: details.filter(([, value]) => value),
            paragraphs: [`Check ${firstName}’s page for things to avoid, and to see who’s already getting what.`],
            path: `/members/${snapshot.id}`,
            button: `See ${firstName}’s gift ideas`,
          }),
        })
      })
    } catch (cause) {
      logger.error('A birthday heads-up could not be sent.', { clubId: clubRef.id, reason: cause instanceof Error ? cause.message : 'unknown' })
    }
  }
}

export const sendBirthdayHeadsUp = onSchedule({ schedule: '0 9 * * *', timeZone: 'America/New_York', secrets: [EMAIL_API_KEY] }, () => runBirthdayHeadsUp())
