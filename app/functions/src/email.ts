import { randomBytes, timingSafeEqual } from 'node:crypto'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import type { DocumentData } from 'firebase-admin/firestore'
import { logger } from 'firebase-functions'
import { defineSecret } from 'firebase-functions/params'
import { onRequest } from 'firebase-functions/v2/https'
import { secretValue } from './plan'
import { db, isEmulator } from './shared'

/**
 * Club emails, sent through Resend (https://resend.com). Nothing is sent, and
 * nothing is saved up to be sent later, until EMAIL_API_KEY holds a real key.
 * In the local emulator, messages are written to `emulatorOutbox` instead.
 */
export const EMAIL_API_KEY = defineSecret('EMAIL_API_KEY')

const SEND_URL = 'https://api.resend.com/emails/batch'
const FROM = 'LitSync <notices@litsync.club>'
const SITE = 'https://litsync.club'
const BATCH_SIZE = 100
/** A ceiling for the whole app, so a bug or abuse can never send without limit. */
const EMAIL_DAILY_LIMIT_EVERYONE = 1000

export type EmailPreference = 'emailReminders' | 'emailUpdates' | 'emailBirthdays'
export type EmailMessage = {
  subject: string
  /** Opening sentence. */
  intro: string
  /** Label and value pairs, such as When and Where. */
  details?: Array<[string, string]>
  /** Extra paragraphs after the details. */
  paragraphs?: string[]
  /** Where the button goes, e.g. `/events/abc`. */
  path: string
  button: string
}

/** Requires EMAIL_API_KEY to be bound to the calling function. */
export function emailEnabled(): boolean {
  return isEmulator() || secretValue(EMAIL_API_KEY) !== ''
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function multiline(value: string): string {
  return escapeHtml(value).replace(/\n/g, '<br>')
}

export function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/** Subjects are one line, whatever a member typed as a title. */
function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, 200)
}

function functionUrl(name: string): string {
  const project = process.env.GCLOUD_PROJECT ?? 'litsync-3705f'
  return isEmulator()
    ? `http://127.0.0.1:5001/${project}/us-central1/${name}`
    : `https://us-central1-${project}.cloudfunctions.net/${name}`
}

/** Links carry the club, so they open the right one for people who belong to several. */
export function siteLink(path: string, clubId: string): string {
  return `${SITE}${path}${path.includes('?') ? '&' : '?'}club=${encodeURIComponent(clubId)}`
}

export function renderEmail(message: EmailMessage, clubId: string, clubName: string, unsubscribeUrl: string): { subject: string; text: string; html: string } {
  const link = siteLink(message.path, clubId)
  const details = message.details ?? []
  const paragraphs = message.paragraphs ?? []
  const reason = `You’re getting this because you belong to ${clubName} on LitSync.`
  return {
    subject: oneLine(message.subject),
    text: [
      message.intro, '',
      ...details.map(([label, value]) => `${label}: ${value}`), ...(details.length ? [''] : []),
      ...paragraphs.flatMap((paragraph) => [paragraph, '']),
      `${message.button}: ${link}`, '',
      '--', reason, `Stop emails from this club: ${unsubscribeUrl}`,
    ].join('\n'),
    html: [
      '<div style="margin:0;padding:24px 12px;background:#f7f7f2"><div style="max-width:560px;margin:0 auto;padding:28px;border:1px solid #e7e9e1;border-radius:14px;background:#fffefa;color:#263b32;font-family:Arial,Helvetica,sans-serif;font-size:17px;line-height:1.55">',
      `<p style="margin:0 0 18px;color:#1e493b;font-family:Georgia,serif;font-size:20px">${escapeHtml(clubName)}</p>`,
      `<p style="margin:0 0 16px">${multiline(message.intro)}</p>`,
      details.length ? `<p style="margin:0 0 16px">${details.map(([label, value]) => `<strong>${escapeHtml(label)}:</strong> ${multiline(value)}`).join('<br>')}</p>` : '',
      ...paragraphs.map((paragraph) => `<p style="margin:0 0 16px">${multiline(paragraph)}</p>`),
      `<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="display:inline-block;padding:13px 22px;border-radius:9px;background:#1e493b;color:#fffdf8;font-weight:bold;text-decoration:none">${escapeHtml(message.button)}</a></p>`,
      `<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #e7e9e1;color:#626b63;font-size:14px">${escapeHtml(reason)} <a href="${escapeHtml(unsubscribeUrl)}" style="color:#626b63">Stop emails from this club</a></p>`,
      '</div></div>',
    ].join(''),
  }
}

async function addressesFor(uids: string[]): Promise<Map<string, string>> {
  const addresses = new Map<string, string>()
  for (let start = 0; start < uids.length; start += 100) {
    const result = await getAuth().getUsers(uids.slice(start, start + 100).map((uid) => ({ uid })))
    for (const user of result.users) if (user.email && !user.disabled) addresses.set(user.uid, user.email)
  }
  return addresses
}

function tokenRef(uid: string) {
  return db.doc(`users/${uid}/private/email`)
}

/** Each person's secret for the "stop emails" link, created the first time they are emailed. */
async function unsubscribeTokens(uids: string[]): Promise<Map<string, string>> {
  const tokens = new Map<string, string>()
  for (let start = 0; start < uids.length; start += 200) {
    const group = uids.slice(start, start + 200)
    const snapshots = await db.getAll(...group.map(tokenRef))
    const batch = db.batch()
    let changed = false
    snapshots.forEach((snapshot, index) => {
      const existing = snapshot.data()?.unsubscribeToken
      const token = typeof existing === 'string' && existing ? existing : randomBytes(24).toString('base64url')
      if (token !== existing) {
        batch.set(snapshot.ref, { unsubscribeToken: token, createdAt: Timestamp.now() }, { merge: true })
        changed = true
      }
      tokens.set(group[index], token)
    })
    if (changed) await batch.commit()
  }
  return tokens
}

/** Sets aside room under the daily ceiling. False means today's allowance would be exceeded. */
async function reserveDailyEmails(count: number): Promise<boolean> {
  const ref = db.doc(`emailDailyUsage/${new Date().toISOString().slice(0, 10)}`)
  return db.runTransaction(async (transaction) => {
    const used = (await transaction.get(ref)).data()?.count
    const total = (typeof used === 'number' ? used : 0) + count
    if (total > EMAIL_DAILY_LIMIT_EVERYONE) return false
    transaction.set(ref, { count: total, updatedAt: FieldValue.serverTimestamp() })
    return true
  })
}

/**
 * Emails the members of one club who want this kind of message, and returns how
 * many were sent. `build` may return null to skip someone. `key` identifies the
 * occasion: repeating a call with the same key never sends a second copy.
 */
export async function emailClub(options: {
  clubId: string
  club: DocumentData
  key: string
  preference: EmailPreference
  exceptUid?: string
  build: (uid: string) => EmailMessage | null
}): Promise<number> {
  if (!emailEnabled()) return 0
  const { clubId, club, key, preference, exceptUid, build } = options
  const members = await db.collection(`clubs/${clubId}/members`).where('status', '==', 'active').select(preference).get()
  const wanted = new Map<string, EmailMessage>()
  for (const member of members.docs) {
    if (member.id === exceptUid || member.data()[preference] === false) continue
    const message = build(member.id)
    if (message) wanted.set(member.id, message)
  }
  const addresses = await addressesFor([...wanted.keys()])
  if (addresses.size === 0) return 0
  if (!(await reserveDailyEmails(addresses.size))) {
    logger.error('The daily email limit for the whole app was reached.', { limit: EMAIL_DAILY_LIMIT_EVERYONE })
    throw new Error('Daily email limit reached.')
  }
  const tokens = await unsubscribeTokens([...addresses.keys()])
  const clubName = clean(club.name, 80) || 'your book club'
  // A steady order keeps each batch identical if the same occasion is retried.
  const emails = [...addresses].sort(([left], [right]) => left.localeCompare(right)).map(([uid, address]) => {
    const query = new URLSearchParams({ u: uid, c: clubId, t: tokens.get(uid)! })
    const unsubscribeUrl = `${functionUrl('emailUnsubscribe')}?${query}`
    return {
      uid,
      from: FROM,
      to: [address],
      ...renderEmail(wanted.get(uid)!, clubId, clubName, unsubscribeUrl),
      headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    }
  })

  if (isEmulator()) {
    await Promise.all(emails.map((email) => db.doc(`emulatorOutbox/${key}_${email.uid}`).set({ ...email, clubId, key })))
    return emails.length
  }
  for (let start = 0; start < emails.length; start += BATCH_SIZE) {
    const batch = emails.slice(start, start + BATCH_SIZE).map(({ uid: _uid, ...email }) => email)
    const response = await fetch(SEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretValue(EMAIL_API_KEY)}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `${key}-${start / BATCH_SIZE}`.slice(0, 256),
      },
      body: JSON.stringify(batch),
      signal: AbortSignal.timeout(20_000),
    })
    if (!response.ok) {
      // The reason helps fix the setup (for example an unverified domain). Never log addresses or the key.
      const reason = (await response.text().catch(() => '')).replace(/[^\s"'<>]+@[^\s"'<>]+/g, '[address]').slice(0, 300)
      logger.error('Club emails were refused by the email service.', { key, status: response.status, reason })
      throw new Error(`The email service answered ${response.status}.`)
    }
  }
  return emails.length
}

function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title></head>`
    + '<body style="margin:0;padding:40px 16px;background:#f7f7f2;color:#263b32;font-family:Arial,Helvetica,sans-serif;font-size:18px;line-height:1.55">'
    + `<main style="max-width:480px;margin:0 auto;padding:28px;border:1px solid #e7e9e1;border-radius:14px;background:#fffefa"><h1 style="margin:0 0 12px;font-family:Georgia,serif;font-weight:400">${escapeHtml(title)}</h1>${body}</main></body></html>`
}

/**
 * The "stop emails" link. Opening it only asks; the button (or the one-click
 * button in Gmail and others, which sends a POST) makes the change. That way a
 * mail scanner that opens every link cannot unsubscribe anyone.
 */
export const emailUnsubscribe = onRequest(async (request, response) => {
  response.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer').type('html')
  const read = (name: string) => (typeof request.query[name] === 'string' ? request.query[name] as string : '')
  const [uid, clubId, token] = [read('u'), read('c'), read('t')]
  const isId = (value: string) => /^[A-Za-z0-9_-]{1,128}$/.test(value)
  const invalid = () => response.status(400).send(page('This link doesn’t work', '<p>Open LitSync and go to My profile → Emails to choose what you get.</p>'))
  if (!isId(uid) || !isId(clubId) || !isId(token)) { invalid(); return }
  const expected = (await tokenRef(uid).get()).data()?.unsubscribeToken
  if (typeof expected !== 'string' || expected.length !== token.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(token))) { invalid(); return }

  if (request.method === 'POST') {
    const memberRef = db.doc(`clubs/${clubId}/members/${uid}`)
    if ((await memberRef.get()).data()?.status === 'active') await memberRef.update({ emailReminders: false, emailUpdates: false, emailBirthdays: false })
    response.send(page('You’re unsubscribed', '<p>This club won’t email you any more. You can turn emails back on in LitSync, under My profile → Emails.</p>'))
    return
  }
  if (request.method !== 'GET') { response.status(405).send(page('That didn’t work', '<p>Please open the link from your email again.</p>')); return }
  const clubName = clean((await db.doc(`clubs/${clubId}`).get()).data()?.name, 80) || 'this club'
  response.send(page('Stop emails?', `<p>You’ll no longer get reminders or updates by email from <strong>${escapeHtml(clubName)}</strong>. You stay in the club.</p><form method="post"><button style="min-height:48px;padding:0 22px;border:0;border-radius:9px;background:#1e493b;color:#fffdf8;font-size:17px;font-weight:bold">Stop these emails</button></form>`))
})
