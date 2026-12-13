export type BookProvider = 'googleBooks' | 'openLibrary' | 'manual'

export type BookFormValues = {
  title: string
  authors: string
  subtitle: string
  publisher: string
  publishedDate: string
  description: string
  isbn10: string
  isbn13: string
  pageCount: string
  categories: string
  language: string
  coverURL: string
  provider: BookProvider
  providerWorkId: string
  providerEditionId: string
}

export type BookMetadata = {
  title: string
  authors: string[]
  subtitle?: string
  publisher?: string
  publishedDate?: string
  description?: string
  isbn10?: string
  isbn13?: string
  pageCount?: number
  categories?: string[]
  language?: string
  coverURL?: string
  provider: BookProvider
  providerWorkId?: string
  providerEditionId?: string
}

export type ClubBook = BookMetadata & {
  id: string
  createdBy: string
  createdAt?: unknown
  updatedAt?: unknown
}

export const BOOK_LIMITS = {
  title: 300,
  author: 120,
  authors: 20,
  subtitle: 300,
  publisher: 200,
  publishedDate: 40,
  description: 10000,
  categories: 30,
  category: 80,
  language: 20,
  coverURL: 2048,
  providerId: 200,
} as const

export function emptyBookForm(provider: BookProvider = 'manual'): BookFormValues {
  return {
    title: '',
    authors: '',
    subtitle: '',
    publisher: '',
    publishedDate: '',
    description: '',
    isbn10: '',
    isbn13: '',
    pageCount: '',
    categories: '',
    language: '',
    coverURL: '',
    provider,
    providerWorkId: '',
    providerEditionId: '',
  }
}

export function bookFormFromBook(book: ClubBook): BookFormValues {
  return {
    title: book.title,
    authors: book.authors.join(', '),
    subtitle: book.subtitle ?? '',
    publisher: book.publisher ?? '',
    publishedDate: book.publishedDate ?? '',
    description: book.description ?? '',
    isbn10: book.isbn10 ?? '',
    isbn13: book.isbn13 ?? '',
    pageCount: book.pageCount === undefined ? '' : String(book.pageCount),
    categories: (book.categories ?? []).join(', '),
    language: book.language ?? '',
    coverURL: book.coverURL ?? '',
    provider: book.provider,
    providerWorkId: book.providerWorkId ?? '',
    providerEditionId: book.providerEditionId ?? '',
  }
}

function trimmed(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

function optionalText(value: string, field: string, maxLength: number): string | undefined {
  const normalized = trimmed(value)
  if (!normalized) return undefined
  if (normalized.length > maxLength) throw new Error(`${field} must be ${maxLength} characters or fewer.`)
  return normalized
}

function splitList(value: string, maxItems: number, maxLength: number, field: string): string[] {
  const items = value
    .split(/[,\n;]/)
    .map((item) => trimmed(item))
    .filter(Boolean)
  if (items.length > maxItems) throw new Error(`${field} can include at most ${maxItems} entries.`)
  const tooLong = items.find((item) => item.length > maxLength)
  if (tooLong) throw new Error(`${field} entries must be ${maxLength} characters or fewer.`)
  return [...new Set(items)]
}

export function normalizeIsbn(value: string): string | undefined {
  const normalized = value.replace(/[\s-]/g, '').toUpperCase()
  if (!normalized) return undefined
  if (!/^\d{9}[\dX]$|^\d{13}$/.test(normalized)) {
    throw new Error('ISBN must be 10 or 13 characters, using digits and an optional final X for ISBN-10.')
  }
  return normalized
}

export function normalizeBookForm(values: BookFormValues): BookMetadata {
  const title = trimmed(values.title)
  if (!title) throw new Error('A book title is required.')
  if (title.length > BOOK_LIMITS.title) throw new Error(`Title must be ${BOOK_LIMITS.title} characters or fewer.`)

  const authors = splitList(values.authors, BOOK_LIMITS.authors, BOOK_LIMITS.author, 'Authors')
  if (authors.length === 0) throw new Error('Add at least one author.')

  const pageCountValue = values.pageCount.trim()
  let pageCount: number | undefined
  if (pageCountValue) {
    const parsed = Number(pageCountValue)
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100000) {
      throw new Error('Page count must be a whole number between 1 and 100,000.')
    }
    pageCount = parsed
  }

  const coverURL = optionalText(values.coverURL, 'Cover URL', BOOK_LIMITS.coverURL)
  if (coverURL) {
    let parsed: URL
    try {
      parsed = new URL(coverURL)
    } catch {
      throw new Error('Cover URL must be a valid web address.')
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Cover URL must use http or https.')
    }
  }

  const provider = values.provider
  if (!['googleBooks', 'openLibrary', 'manual'].includes(provider)) throw new Error('Choose a valid book source.')

  return {
    title,
    authors,
    subtitle: optionalText(values.subtitle, 'Subtitle', BOOK_LIMITS.subtitle),
    publisher: optionalText(values.publisher, 'Publisher', BOOK_LIMITS.publisher),
    publishedDate: optionalText(values.publishedDate, 'Publication date', BOOK_LIMITS.publishedDate),
    description: optionalText(values.description, 'Description', BOOK_LIMITS.description),
    isbn10: normalizeIsbn(values.isbn10),
    isbn13: normalizeIsbn(values.isbn13),
    pageCount,
    categories: splitList(values.categories, BOOK_LIMITS.categories, BOOK_LIMITS.category, 'Categories'),
    language: optionalText(values.language, 'Language', BOOK_LIMITS.language),
    coverURL,
    provider,
    providerWorkId: optionalText(values.providerWorkId, 'Provider work ID', BOOK_LIMITS.providerId),
    providerEditionId: optionalText(values.providerEditionId, 'Provider edition ID', BOOK_LIMITS.providerId),
  }
}

/**
 * Firestore rejects `undefined` values, so a new book record only carries the
 * optional fields that were actually filled in. Empty lists are omitted too.
 */
export function bookCreatePayload(metadata: BookMetadata): Record<string, unknown> {
  const payload: Record<string, unknown> = {}
  Object.entries(metadata).forEach(([key, value]) => {
    if (value === undefined) return
    if (Array.isArray(value) && value.length === 0) return
    payload[key] = value
  })
  return payload
}

export function bookIdentityKeys(book: Pick<BookMetadata, 'isbn10' | 'isbn13' | 'provider' | 'providerEditionId'>): string[] {
  const keys: string[] = []
  if (book.isbn13) keys.push(`isbn13:${book.isbn13}`)
  if (book.isbn10) keys.push(`isbn10:${book.isbn10}`)
  if (book.provider !== 'manual' && book.providerEditionId) {
    keys.push(`${book.provider}:edition:${book.providerEditionId}`)
  }
  return keys
}

export function findReusableBook(books: ClubBook[], candidate: BookMetadata): ClubBook | null {
  const candidateKeys = new Set(bookIdentityKeys(candidate))
  const strongMatch = candidateKeys.size === 0
    ? undefined
    : books.find((book) => bookIdentityKeys(book).some((key) => candidateKeys.has(key)))
  if (strongMatch) return strongMatch

  // A provider work ID identifies a work, not an edition. Only reuse it when both
  // records lack an edition ID; otherwise two editions could be silently merged.
  if (candidate.provider === 'manual' || !candidate.providerWorkId || candidate.providerEditionId) return null
  return books.find((book) => book.provider === candidate.provider
    && book.providerWorkId === candidate.providerWorkId
    && !book.providerEditionId) ?? null
}

function normalizedTitle(value: string): string {
  return value
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export function findPossibleDuplicates(books: ClubBook[], candidate: BookMetadata, excludeBookId?: string): ClubBook[] {
  const title = normalizedTitle(candidate.title)
  const firstAuthor = normalizedTitle(candidate.authors[0] ?? '')
  return books.filter((book) => {
    if (book.id === excludeBookId) return false
    if (normalizedTitle(book.title) !== title) return false
    return firstAuthor.length === 0 || normalizedTitle(book.authors[0] ?? '') === firstAuthor
  })
}

export function matchesBookQuery(book: BookMetadata, rawQuery: string): boolean {
  const query = rawQuery.trim().toLocaleLowerCase()
  if (!query) return true
  const haystack = [
    book.title,
    ...book.authors,
    book.publishedDate ?? '',
    book.isbn10 ?? '',
    book.isbn13 ?? '',
    ...(book.categories ?? []),
  ].join(' ').toLocaleLowerCase()
  return query.split(/\s+/).every((part) => haystack.includes(part))
}

export function describeBook(book: BookMetadata): string {
  const details = [book.authors.join(', ')]
  if (book.publishedDate) details.push(book.publishedDate)
  const isbn = book.isbn13 ?? book.isbn10
  if (isbn) details.push(`ISBN ${isbn}`)
  return details.join(' · ')
}

export function readMonthToDate(value: string): Date {
  const match = /^(\d{4})-(\d{2})$/.exec(value)
  if (!match) throw new Error('Choose a valid reading month.')
  const year = Number(match[1])
  const month = Number(match[2])
  if (year < 1000 || year > 9999 || month < 1 || month > 12) throw new Error('Choose a valid reading month.')
  return new Date(Date.UTC(year, month - 1, 1, 12))
}

export function dateToReadMonth(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

export function formatReadMonth(date: Date): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date)
}

/** The four-digit year from a stored publication date ("2021-05" -> "2021"), or ''. */
export function bookYear(publishedDate: string | undefined): string {
  return /\b(\d{4})\b/.exec(publishedDate ?? '')?.[1] ?? ''
}

/** "Author One, Author Two · 2021" — the short line shown under a title. */
export function describeBookBrief(book: Pick<BookMetadata, 'authors' | 'publishedDate'>): string {
  const details = [book.authors.join(', ')]
  const year = bookYear(book.publishedDate)
  if (year) details.push(year)
  return details.filter(Boolean).join(' · ')
}

/** Up to three initials for a placeholder cover. */
export function bookInitials(title: string): string {
  return title.split(/\s+/).filter(Boolean).slice(0, 3).map((word) => word.charAt(0).toUpperCase()).join('') || 'BK'
}

export function sortBooksByTitle<Book extends Pick<BookMetadata, 'title'>>(books: Book[]): Book[] {
  return [...books].sort((left, right) => left.title.localeCompare(right.title))
}

/**
 * A preview of a half-typed or looked-up book that never throws, for showing
 * a result row or confirmation card before the details are checked.
 */
export function previewBookForm(values: BookFormValues): BookMetadata {
  try {
    return normalizeBookForm(values)
  } catch {
    const authors = values.authors.split(/[,\n;]/).map((author) => author.trim()).filter(Boolean)
    const coverURL = /^https?:\/\//.test(values.coverURL.trim()) ? values.coverURL.trim() : undefined
    return {
      title: values.title.trim() || 'Untitled book',
      authors: authors.length > 0 ? authors : ['Unknown author'],
      publishedDate: values.publishedDate.trim() || undefined,
      coverURL,
      provider: values.provider,
    }
  }
}

/** True when the form has everything needed to save (title, author, valid ISBNs…). */
export function isBookFormComplete(values: BookFormValues): boolean {
  try {
    normalizeBookForm(values)
    return true
  } catch {
    return false
  }
}
