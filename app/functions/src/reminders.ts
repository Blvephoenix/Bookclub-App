import { getAuth } from 'firebase-admin/auth'
import { GrpcStatus, Timestamp } from 'firebase-admin/firestore'
import type { DocumentData, QueryDocumentSnapshot } from 'firebase-admin/firestore'
import { logger } from 'firebase-functions'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { STRIPE_SECRET_KEY, effectivePlan } from './plan'
import { db } from './shared'

const HOUR_MS = 60 * 60 * 1000
const WINDOW_START_HOURS = 20
const WINDOW_END_HOURS = 28

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function formatStart(startsAt: Timestamp, timezone: unknown): string {
  const options: Intl.DateTimeFormatOptions = { dateStyle: 'full', timeStyle: 'short' }
  try {
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone: text(timezone, 80) || 'UTC' }).format(startsAt.toDate())
  } catch {
    return `${new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(startsAt.toDate())} UTC`
  }
}

async function memberEmails(uids: string[]): Promise<Map<string, string>> {
  const emails = new Map<string, string>()
  for (let start = 0; start < uids.length; start += 100) {
    const result = await getAuth().getUsers(uids.slice(start, start + 100).map((uid) => ({ uid })))
    for (const user of result.users) {
      if (user.email && !user.disabled) emails.set(user.uid, user.email)
    }
  }
  return emails
}

function reminderMessage(clubName: string, event: DocumentData, bookTitle: string) {
  const title = text(event.title, 120) || 'Book club meeting'
  const when = formatStart(event.startsAt, event.timezone)
  const details: Array<[string, string]> = [['When', when]]
  const venue = [text(event.venueName, 160), text(event.venueAddress, 500)].filter(Boolean).join(', ')
  if (venue) details.push(['Where', venue])
  if (bookTitle) details.push(['Book', bookTitle])
  const bringNote = text(event.bringNote, 500)
  if (bringNote) details.push(['Please bring', bringNote])
  const online = text(event.onlineDetails, 1000)
  if (online) details.push(['Joining online', online])
  const closing = 'You can let everyone know whether you are coming in LitSync.'
  const footer = `You are getting this because you belong to ${clubName} on LitSync. You can turn reminder emails off on your profile page.`

  return {
    subject: `Reminder: ${title} is tomorrow`,
    text: [
      `A friendly reminder from ${clubName}: ${title} is coming up.`,
      '',
      ...details.map(([label, value]) => `${label}: ${value}`),
      '',
      closing,
      '',
      footer,
    ].join('\n'),
    html: [
      `<p>A friendly reminder from <strong>${escapeHtml(clubName)}</strong>: <strong>${escapeHtml(title)}</strong> is coming up.</p>`,
      '<p>',
      details.map(([label, value]) => `<strong>${escapeHtml(label)}:</strong> ${escapeHtml(value).replace(/\n/g, '<br>')}`).join('<br>'),
      '</p>',
      `<p>${escapeHtml(closing)}</p>`,
      `<p style="color:#666;font-size:13px">${escapeHtml(footer)}</p>`,
    ].join(''),
  }
}

async function remindForEvent(eventSnapshot: QueryDocumentSnapshot) {
  const clubRef = eventSnapshot.ref.parent.parent
  // Only meetings stored directly under a club count; ignore any other collection named "events".
  if (!clubRef || clubRef.parent.id !== 'clubs' || clubRef.parent.parent !== null) return
  const event = eventSnapshot.data()
  if (event.status !== 'scheduled' || !(event.startsAt instanceof Timestamp)) return

  const club = (await clubRef.get()).data()
  if (!club || club.status !== 'active' || effectivePlan(club) !== 'pro') return

  const logRef = db.doc(`reminderLog/${clubRef.id}_${eventSnapshot.id}`)
  if ((await logRef.get()).exists) return

  const members = await clubRef.collection('members').where('status', '==', 'active').select('emailReminders').get()
  const recipients = members.docs.filter((member) => member.data().emailReminders !== false).map((member) => member.id)
  const emails = await memberEmails(recipients)
  const bookId = text(event.bookId, 200)
  const book = bookId && !bookId.includes('/') ? (await clubRef.collection('books').doc(bookId).get()).data() : undefined
  const message = reminderMessage(text(club.name, 80) || 'your book club', event, text(book?.title, 300))

  // Each email has a fixed ID per member and meeting and is only ever created,
  // so a retried or overlapping run can never send the same reminder twice.
  const writer = db.bulkWriter()
  writer.onWriteError((error) => error.code !== GrpcStatus.ALREADY_EXISTS && error.failedAttempts < 3)
  let failed = 0
  for (const [uid, email] of emails) {
    writer
      .create(db.doc(`mail/${clubRef.id}_${eventSnapshot.id}_${uid}`), { to: [email], message, createdAt: Timestamp.now() })
      .catch((error: { code?: number }) => {
        if (error.code !== GrpcStatus.ALREADY_EXISTS) failed += 1
      })
  }
  await writer.close()
  if (failed > 0) throw new Error(`${failed} reminder emails could not be queued.`)
  await logRef.set({
    clubId: clubRef.id,
    eventId: eventSnapshot.id,
    startsAt: event.startsAt,
    sentCount: emails.size,
    createdAt: Timestamp.now(),
  })
}

export const sendEventReminders = onSchedule({ schedule: 'every 60 minutes', secrets: [STRIPE_SECRET_KEY] }, async () => {
  const now = Date.now()
  const upcoming = await db.collectionGroup('events')
    .where('startsAt', '>=', Timestamp.fromMillis(now + WINDOW_START_HOURS * HOUR_MS))
    .where('startsAt', '<=', Timestamp.fromMillis(now + WINDOW_END_HOURS * HOUR_MS))
    .get()

  for (const eventSnapshot of upcoming.docs) {
    try {
      await remindForEvent(eventSnapshot)
    } catch (cause) {
      logger.error('A meeting reminder could not be prepared.', {
        eventPath: eventSnapshot.ref.path,
        reason: cause instanceof Error ? cause.message : 'unknown',
      })
    }
  }
})
