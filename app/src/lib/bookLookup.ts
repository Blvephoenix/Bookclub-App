import {
  BOOK_LIMITS,
  emptyBookForm,
  normalizeIsbn,
  type BookFormValues,
} from './books'

export type BookLookupResult = {
  sourceId: string
  form: BookFormValues
}

type GoogleBooksVolume = {
  id?: unknown
  volumeInfo?: {
    title?: unknown
    authors?: unknown
    subtitle?: unknown
    publisher?: unknown
    publishedDate?: unknown
    description?: unknown
    industryIdentifiers?: Array<{ type?: unknown; identifier?: unknown }> | unknown
    pageCount?: unknown
    categories?: unknown
    language?: unknown
    imageLinks?: { thumbnail?: unknown; smallThumbnail?: unknown } | unknown
  }
}

type GoogleBooksResponse = {
  totalItems?: unknown
  items?: unknown
}

export type BookLookupConfig = {
  apiKey?: string
  endpoint?: string
  maxResults?: number
}

export type BookLookup = {
  isConfigured: boolean
  search(query: string, signal?: AbortSignal): Promise<BookLookupResult[]>
}

const DEFAULT_ENDPOINT = 'https://www.googleapis.com/books/v1/volumes'
const LOOKUP_LIMIT = 8

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
}

function safeIsbn(value: unknown): string {
  const candidate = text(value)
  if (!candidate) return ''
  try {
    return normalizeIsbn(candidate) ?? ''
  } catch {
    return ''
  }
}

function coverURL(value: unknown): string {
  const url = text(value).replace(/^http:\/\//i, 'https://')
  return url.length <= BOOK_LIMITS.coverURL ? url : ''
}

function volumeToForm(volume: GoogleBooksVolume): BookLookupResult | null {
  const sourceId = text(volume.id)
  const info = volume.volumeInfo
  if (!sourceId || !info) return null

  const title = text(info.title)
  const authors = stringList(info.authors)
  if (!title || authors.length === 0) return null

  const identifiers = Array.isArray(info.industryIdentifiers) ? info.industryIdentifiers : []
  let isbn10 = ''
  let isbn13 = ''
  identifiers.forEach((identifier) => {
    if (!identifier || typeof identifier !== 'object') return
    if (identifier.type === 'ISBN_10' && !isbn10) isbn10 = safeIsbn(identifier.identifier)
    if (identifier.type === 'ISBN_13' && !isbn13) isbn13 = safeIsbn(identifier.identifier)
  })

  let providerEditionId = sourceId
  if (providerEditionId.length > BOOK_LIMITS.providerId) providerEditionId = ''

  const links = info.imageLinks && typeof info.imageLinks === 'object'
    ? info.imageLinks as { thumbnail?: unknown; smallThumbnail?: unknown }
    : {}
  const form: BookFormValues = {
    ...emptyBookForm('googleBooks'),
    title: title.slice(0, BOOK_LIMITS.title),
    authors: authors.slice(0, BOOK_LIMITS.authors).join(', '),
    subtitle: text(info.subtitle).slice(0, BOOK_LIMITS.subtitle),
    publisher: text(info.publisher).slice(0, BOOK_LIMITS.publisher),
    publishedDate: text(info.publishedDate).slice(0, BOOK_LIMITS.publishedDate),
    description: text(info.description).slice(0, BOOK_LIMITS.description),
    isbn10,
    isbn13,
    pageCount: typeof info.pageCount === 'number' && Number.isInteger(info.pageCount) && info.pageCount > 0 ? String(info.pageCount) : '',
    categories: stringList(info.categories).slice(0, BOOK_LIMITS.categories).join(', '),
    language: text(info.language).slice(0, BOOK_LIMITS.language),
    coverURL: coverURL(links.thumbnail ?? links.smallThumbnail),
    providerEditionId,
  }

  return { sourceId, form }
}

/**
 * External lookup is deliberately opt-in. Without an explicitly configured key,
 * no network request is made and manual entry remains the only way to add a
 * book. The adapter is also tested with static fixtures, so no live provider
 * quota, billing, or API key is required in development.
 */
export function createGoogleBooksLookup(config: BookLookupConfig = {}): BookLookup {
  const apiKey = config.apiKey?.trim() ?? ''
  const endpoint = (config.endpoint ?? DEFAULT_ENDPOINT).trim()
  const isConfigured = Boolean(apiKey && endpoint)

  return {
    isConfigured,
    async search(query, signal) {
      if (!isConfigured) return []
      const trimmed = query.trim()
      if (trimmed.length < 2) return []

      const url = new URL(endpoint)
      url.searchParams.set('q', trimmed.slice(0, 200))
      url.searchParams.set('maxResults', String(config.maxResults ?? LOOKUP_LIMIT))
      url.searchParams.set('key', apiKey)

      const response = await fetch(url, { signal, headers: { Accept: 'application/json' } })
      if (!response.ok) throw new Error(`Book lookup is unavailable (${response.status}).`)

      const data = await response.json() as GoogleBooksResponse
      if (!Array.isArray(data.items)) return []
      return data.items
        .filter((item): item is GoogleBooksVolume => Boolean(item && typeof item === 'object'))
        .map(volumeToForm)
        .filter((result): result is BookLookupResult => result !== null)
    },
  }
}
