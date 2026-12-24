import type { DocumentData } from 'firebase-admin/firestore'
import { defineSecret, defineString } from 'firebase-functions/params'

export const OPENROUTER_API_KEY = defineSecret('OPENROUTER_API_KEY')
export const STRIPE_SECRET_KEY = defineSecret('STRIPE_SECRET_KEY')
export const STRIPE_WEBHOOK_SECRET = defineSecret('STRIPE_WEBHOOK_SECRET')
export const OPENROUTER_MODEL = defineString('OPENROUTER_MODEL', { default: 'anthropic/claude-haiku-4.5' })
export const STRIPE_PRICE_ID = defineString('STRIPE_PRICE_ID', { default: '' })

export type Plan = 'free' | 'pro'

const AI_MONTHLY_LIMIT: Record<Plan, number> = { free: 10, pro: 300 }
const PRO_STATUSES = ['active', 'trialing']

/**
 * Returns a secret's value, or '' when it is not configured. A secret counts as
 * not configured when it is missing (for example in the emulator), empty, or
 * holds the placeholder text `unset`.
 */
export function secretValue(secret: { name: string; value: () => string }): string {
  let value = process.env[secret.name]
  if (value === undefined) {
    // Only fall back to the SDK accessor when deployed; it logs a warning for missing values.
    if (process.env.FUNCTIONS_EMULATOR === 'true') return ''
    try {
      value = secret.value()
    } catch {
      return ''
    }
  }
  const trimmed = (value ?? '').trim()
  return trimmed === '' || trimmed.toLowerCase() === 'unset' ? '' : trimmed
}

function stringParam(param: { name: string; value: () => string }): string {
  try {
    return (param.value() ?? '').trim()
  } catch {
    return (process.env[param.name] ?? '').trim()
  }
}

/** The price ID, or '' when payments are not set up (empty or the placeholder `unset`). */
export function stripePriceId(): string {
  const value = stringParam(STRIPE_PRICE_ID)
  return value.toLowerCase() === 'unset' ? '' : value
}

export function openRouterModel(): string {
  return stringParam(OPENROUTER_MODEL) || 'anthropic/claude-haiku-4.5'
}

/** Requires STRIPE_SECRET_KEY to be bound to the calling function. */
export function billingEnabled(): boolean {
  return secretValue(STRIPE_SECRET_KEY) !== '' && stripePriceId() !== ''
}

/**
 * A club is Pro when it has an active subscription or was gifted Pro by hand
 * (`plan: 'pro'`, `planSource: 'gift'` on the club document). While online
 * payments are switched off nobody can subscribe, so only gifted clubs are Pro.
 */
export function effectivePlan(club: DocumentData | undefined): Plan {
  if (club?.plan === 'pro' && club.planSource === 'gift') return 'pro'
  if (!billingEnabled()) return 'free'
  const statusOk = club?.planStatus === undefined || PRO_STATUSES.includes(club.planStatus)
  return club?.plan === 'pro' && statusOk ? 'pro' : 'free'
}

export function aiMonthlyLimit(plan: Plan): number {
  return AI_MONTHLY_LIMIT[plan]
}

/**
 * Safety limits on what the AI helper can cost, on top of each club's monthly
 * allowance. They count every request sent to the AI service, including ones
 * that fail, and start again at midnight UTC.
 */
export const AI_DAILY_LIMIT_PER_PERSON = 25
export const AI_DAILY_LIMIT_EVERYONE = 250

/** Usage document ID for the current month, e.g. `2026-12` (UTC). */
export function usageMonthKey(date = new Date()): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

export function proStatus(status: string): boolean {
  return PRO_STATUSES.includes(status)
}
