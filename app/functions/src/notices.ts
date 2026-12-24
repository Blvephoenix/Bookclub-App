import { Timestamp } from 'firebase-admin/firestore'
import type { DocumentData } from 'firebase-admin/firestore'
import { logger } from 'firebase-functions'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { EMAIL_API_KEY, clean, emailClub, emailEnabled, type EmailMessage } from './email'
import { formatDay, formatStart, whereText } from './eventText'
import { db, onlyKeys, payloadRecord, requireActiveMember, requireUid, requiredId } from './shared'

const KINDS = ['eventCreated', 'eventChanged', 'eventCancelled', 'eventRestored', 'bookVote', 'dateVote'] as const
type NoticeKind = (typeof KINDS)[number]

/** Enough for a busy day of planning, but not for pestering people. */
const CLUB_NOTICES_PER_DAY = 12
const MAX_DATES_LISTED = 12

async function reserveClubNotice(clubId: string) {
  const day = new Date().toISOString().slice(0, 10)
  const ref = db.doc(`clubs/${clubId}/private/emailNotices`)
  await db.runTransaction(async (transaction) => {
    const data = (await transaction.get(ref)).data()
    const count = data?.day === day && typeof data.count === 'number' ? data.count : 0
    if (count >= CLUB_NOTICES_PER_DAY) {
      throw new HttpsError('resource-exhausted', 'Your club has sent a lot of emails today, so this one wasn’t sent. Everyone can still see the change in LitSync.')
    }
    transaction.set(ref, { day, count: count + 1 })
  })
}

/** Dates of the upcoming gatherings in the same series, soonest first. */
async function seriesDates(clubId: string, event: DocumentData): Promise<string[]> {
  if (typeof event.seriesId !== 'string' || !event.seriesId) return []
  const series = await db.collection(`clubs/${clubId}/events`).where('seriesId', '==', event.seriesId).get()
  return series.docs.map((entry) => entry.data())
    .filter((entry) => entry.status === event.status && entry.startsAt instanceof Timestamp && entry.startsAt.toMillis() >= Date.now())
    .sort((left, right) => left.startsAt.toMillis() - right.startsAt.toMillis())
    .slice(0, MAX_DATES_LISTED)
    .map((entry) => formatStart(entry.startsAt, entry.timezone))
}

async function eventNotice(kind: NoticeKind, clubId: string, eventId: string, event: DocumentData, wholeSeries: boolean): Promise<EmailMessage | null> {
  if (!(event.startsAt instanceof Timestamp) || event.startsAt.toMillis() < Date.now()) return null
  if ((kind === 'eventCancelled') !== (event.status === 'cancelled')) return null
  const title = clean(event.title, 120) || 'Gathering'
  const dates = wholeSeries ? await seriesDates(clubId, event) : []
  const details: Array<[string, string]> = dates.length > 1 ? [['Dates', `\n${dates.join('\n')}`]] : [['When', formatStart(event.startsAt, event.timezone)]]
  const where = whereText(event)
  if (where && kind !== 'eventCancelled') details.push(['Where', where])
  const bringNote = clean(event.bringNote, 500)
  if (bringNote && kind !== 'eventCancelled') details.push(['Please bring', bringNote])
  const path = `/events/${eventId}`
  const day = formatDay(event.startsAt, event.timezone)
  switch (kind) {
    case 'eventCreated':
      return dates.length > 1
        ? { subject: `New dates: ${title}`, intro: `“${title}” now has ${dates.length} dates on the calendar.`, details, path, button: 'See the dates and reply' }
        : { subject: `New gathering: ${title}, ${day}`, intro: `“${title}” is on the calendar. Can you make it?`, details, path, button: 'Say if you’re coming' }
    case 'eventChanged':
      return { subject: `Changed: ${title}, ${day}`, intro: `The plan for “${title}” has changed. Here’s how it stands now.`, details, path, button: 'See the new plan' }
    case 'eventCancelled':
      return dates.length > 1
        ? { subject: `Cancelled: ${title}`, intro: `These dates for “${title}” have been cancelled.`, details, path: '/events', button: 'See all gatherings' }
        : { subject: `Cancelled: ${title}, ${day}`, intro: `“${title}” has been cancelled.`, details, path: '/events', button: 'See all gatherings' }
    case 'eventRestored':
      return { subject: `Back on: ${title}, ${day}`, intro: `Good news: “${title}” is back on.`, details, path, button: 'Say if you’re coming' }
    default:
      return null
  }
}

/** Emails a club's members about something an organizer just did. */
export const notifyClub = onCall({ secrets: [EMAIL_API_KEY], timeoutSeconds: 60 }, async (request) => {
  const uid = requireUid(request)
  const data = payloadRecord(request.data)
  onlyKeys(data, ['clubId', 'kind', 'id', 'series'])
  const clubId = requiredId(data.clubId, 'Club ID')
  const id = requiredId(data.id, 'ID')
  const kind = KINDS.find((candidate) => candidate === data.kind)
  if (!kind) throw new HttpsError('invalid-argument', 'That notice is not available.')
  if (data.series !== undefined && typeof data.series !== 'boolean') throw new HttpsError('invalid-argument', 'That notice is not valid.')
  const { role, club } = await requireActiveMember(clubId, uid)
  if (role === 'member') throw new HttpsError('permission-denied', 'Only the club’s organizers can email the club.')
  if (!emailEnabled()) return { sent: 0, emailEnabled: false }

  const collection = kind === 'bookVote' ? 'polls' : kind === 'dateVote' ? 'datePolls' : 'events'
  const record = (await db.doc(`clubs/${clubId}/${collection}/${id}`).get()).data()
  if (!record) throw new HttpsError('not-found', 'That could not be found. It may have been removed.')
  let message: EmailMessage | null
  if (kind === 'bookVote' || kind === 'dateVote') {
    const title = clean(record.title, 120)
    message = record.status !== 'open' ? null : kind === 'bookVote'
      ? { subject: `Vote: ${title || 'our next book'}`, intro: `There’s a new vote: “${title || 'What should we read next?'}”`, paragraphs: ['Pick your favorite. You can change your mind until the vote closes.'], path: '/recommendations', button: 'Cast your vote' }
      : { subject: `When can you make it? ${title}`, intro: `We’re choosing a date for “${title || 'our next gathering'}”.`, paragraphs: ['Tick every date that works for you, and we’ll go with the one that suits most people.'], path: '/events', button: 'Pick your dates' }
  } else {
    message = await eventNotice(kind, clubId, id, record, data.series === true)
  }
  if (!message) return { sent: 0, emailEnabled: true }

  await reserveClubNotice(clubId)
  const version = record.updatedAt instanceof Timestamp ? record.updatedAt.toMillis() : 0
  try {
    const sent = await emailClub({ clubId, club, key: `${kind}-${clubId}-${id}-${version}`, preference: 'emailUpdates', exceptUid: uid, build: () => message })
    return { sent, emailEnabled: true }
  } catch (cause) {
    logger.error('A club notice could not be emailed.', { kind, clubId, reason: cause instanceof Error ? cause.message : 'unknown' })
    throw new HttpsError('aborted', 'Your change is saved, but the email couldn’t be sent just now.')
  }
})
