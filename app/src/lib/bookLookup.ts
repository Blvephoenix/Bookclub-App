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

// ---------------------------------------------------------------------------
// Open Library — free, no API key. This is the default live lookup.
// https://openlibrary.org/dev/docs/api/search
// ---------------------------------------------------------------------------

type OpenLibraryDoc = {
  key?: unknown
  title?: unknown
  subtitle?: unknown
  author_name?: unknown
  first_publish_year?: unknown
  cover_i?: unknown
  number_of_pages_median?: unknown
  publisher?: unknown
  subject?: unknown
  language?: unknown
}

export type OpenLibraryConfig = {
  endpoint?: string
  authorsEndpoint?: string
  coversBase?: string
  maxResults?: number
}

const OPEN_LIBRARY_SEARCH = 'https://openlibrary.org/search.json'
const OPEN_LIBRARY_AUTHORS = 'https://openlibrary.org/search/authors.json'
const OPEN_LIBRARY_COVERS = 'https://covers.openlibrary.org/b/id'
const OPEN_LIBRARY_FIELDS = 'key,title,subtitle,author_name,first_publish_year,cover_i,number_of_pages_median,publisher,subject,language'

/** Returns the bare ISBN when the whole query is one, otherwise ''. */
export function isbnFromQuery(query: string): string {
  const compact = query.replace(/[\s-]/g, '').toUpperCase()
  return /^\d{9}[\dX]$|^\d{13}$/.test(compact) ? compact : ''
}

function openLibraryDocToForm(doc: OpenLibraryDoc, isbn: string, coversBase: string): BookLookupResult | null {
  const sourceId = text(doc.key)
  const title = text(doc.title)
  const authors = stringList(doc.author_name)
  if (!sourceId || !title || authors.length === 0) return null

  const year = typeof doc.first_publish_year === 'number' && Number.isInteger(doc.first_publish_year) ? String(doc.first_publish_year) : ''
  const pages = typeof doc.number_of_pages_median === 'number' && Number.isInteger(doc.number_of_pages_median) && doc.number_of_pages_median > 0
    ? String(doc.number_of_pages_median)
    : ''
  const cover = typeof doc.cover_i === 'number' && doc.cover_i > 0 ? `${coversBase}/${doc.cover_i}-M.jpg` : ''
  const form: BookFormValues = {
    ...emptyBookForm('openLibrary'),
    title: title.slice(0, BOOK_LIMITS.title),
    authors: authors.slice(0, 5).map((author) => author.slice(0, BOOK_LIMITS.author)).join(', '),
    subtitle: text(doc.subtitle).slice(0, BOOK_LIMITS.subtitle),
    publisher: (stringList(doc.publisher)[0] ?? '').slice(0, BOOK_LIMITS.publisher),
    publishedDate: year,
    isbn10: isbn.length === 10 ? isbn : '',
    isbn13: isbn.length === 13 ? isbn : '',
    pageCount: pages,
    categories: stringList(doc.subject).filter((subject) => subject.length <= BOOK_LIMITS.category && !subject.includes(',')).slice(0, 4).join(', '),
    language: (stringList(doc.language)[0] ?? '').slice(0, BOOK_LIMITS.language),
    coverURL: cover,
    providerWorkId: sourceId.length <= BOOK_LIMITS.providerId ? sourceId : '',
  }
  return { sourceId, form }
}

export type OnlineBookLookup = BookLookup & {
  /** Name shown to members, e.g. "Open Library". */
  sourceLabel: string
  /** Author-name suggestions for type-ahead fields. */
  searchAuthors(query: string, signal?: AbortSignal): Promise<string[]>
}

export function createOpenLibraryLookup(config: OpenLibraryConfig = {}): OnlineBookLookup {
  const endpoint = config.endpoint ?? OPEN_LIBRARY_SEARCH
  const authorsEndpoint = config.authorsEndpoint ?? OPEN_LIBRARY_AUTHORS
  const coversBase = config.coversBase ?? OPEN_LIBRARY_COVERS
  const limit = config.maxResults ?? LOOKUP_LIMIT

  return {
    isConfigured: true,
    sourceLabel: 'Open Library',
    async search(query, signal) {
      const trimmed = query.trim()
      if (trimmed.length < 2) return []
      const isbn = isbnFromQuery(trimmed)
      const url = new URL(endpoint)
      url.searchParams.set('q', isbn ? `isbn:${isbn}` : trimmed.slice(0, 200))
      url.searchParams.set('fields', OPEN_LIBRARY_FIELDS)
      url.searchParams.set('limit', String(limit))

      const response = await fetch(url, { signal, headers: { Accept: 'application/json' } })
      if (!response.ok) throw new Error(`Book lookup is unavailable (${response.status}).`)
      const data = await response.json() as { docs?: unknown }
      if (!Array.isArray(data.docs)) return []
      return data.docs
        .filter((doc): doc is OpenLibraryDoc => Boolean(doc && typeof doc === 'object'))
        .map((doc) => openLibraryDocToForm(doc, isbn, coversBase))
        .filter((result): result is BookLookupResult => result !== null)
    },
    async searchAuthors(query, signal) {
      const trimmed = query.trim()
      if (trimmed.length < 2) return []
      const url = new URL(authorsEndpoint)
      url.searchParams.set('q', trimmed.slice(0, 100))
      url.searchParams.set('limit', '6')
      const response = await fetch(url, { signal, headers: { Accept: 'application/json' } })
      if (!response.ok) throw new Error(`Author lookup is unavailable (${response.status}).`)
      const data = await response.json() as { docs?: unknown }
      if (!Array.isArray(data.docs)) return []
      const names = data.docs
        .map((doc) => (doc && typeof doc === 'object' ? text((doc as { name?: unknown }).name) : ''))
        .filter((name) => name.length > 0 && name.length <= BOOK_LIMITS.author)
      return [...new Set(names)]
    },
  }
}

/**
 * The lookup the app uses everywhere. Open Library needs no key, so live lookup
 * always works. When a Google Books key is configured it is tried first (it
 * tends to have better covers and ISBNs) and Open Library is the fallback.
 */
export function createOnlineBookLookup(config: { googleApiKey?: string } = {}): OnlineBookLookup {
  const google = createGoogleBooksLookup({ apiKey: config.googleApiKey })
  const openLibrary = createOpenLibraryLookup()
  return {
    isConfigured: true,
    sourceLabel: google.isConfigured ? 'Google Books and Open Library' : 'Open Library',
    async search(query, signal) {
      if (google.isConfigured) {
        const isbn = isbnFromQuery(query)
        try {
          const results = await google.search(isbn ? `isbn:${isbn}` : query, signal)
          if (results.length > 0) return results
        } catch (cause) {
          if (signal?.aborted) throw cause
        }
      }
      return openLibrary.search(query, signal)
    },
    searchAuthors: (query, signal) => openLibrary.searchAuthors(query, signal),
  }
}

export const onlineBookLookup = createOnlineBookLookup({
  googleApiKey: import.meta.env?.VITE_GOOGLE_BOOKS_API_KEY as string | undefined,
})
