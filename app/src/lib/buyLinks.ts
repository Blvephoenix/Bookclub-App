/** Links that help a member get hold of a book. Pure; no network. */

export type BuyLink = { id: 'bookshop' | 'library'; label: string; href: string; note: string }

type BookForLinks = { title: string; authors: string[]; isbn13?: string; isbn10?: string }

/** "Title First Author" — what a person would type into a shop's search box. */
export function bookSearchText(book: Pick<BookForLinks, 'title' | 'authors'>): string {
  return [book.title, book.authors[0] ?? ''].map((part) => part.trim()).filter(Boolean).join(' ')
}

function cleanAffiliateId(value: string | undefined): string {
  const trimmed = (value ?? '').trim()
  return /^[A-Za-z0-9_-]{1,40}$/.test(trimmed) ? trimmed : ''
}

function cleanIsbn13(value: string | undefined): string {
  const compact = (value ?? '').replace(/[\s-]/g, '')
  return /^\d{13}$/.test(compact) ? compact : ''
}

/** Bookshop.org supports independent bookshops. With an affiliate id and an ISBN-13 the link goes straight to the book. */
export function bookshopLink(book: BookForLinks, affiliateId?: string): string {
  const id = cleanAffiliateId(affiliateId)
  const isbn13 = cleanIsbn13(book.isbn13)
  if (id && isbn13) return `https://bookshop.org/a/${id}/${isbn13}`
  return `https://bookshop.org/search?keywords=${encodeURIComponent(isbn13 || bookSearchText(book))}`
}

/** WorldCat finds the book in libraries near the reader. */
export function libraryLink(book: BookForLinks): string {
  const query = cleanIsbn13(book.isbn13) || (book.isbn10 ?? '').replace(/[\s-]/g, '') || bookSearchText(book)
  return `https://www.worldcat.org/search?q=${encodeURIComponent(query)}`
}

export function buyLinksForBook(book: BookForLinks, affiliateId?: string): BuyLink[] {
  return [
    { id: 'bookshop', label: 'Buy from Bookshop.org', href: bookshopLink(book, affiliateId), note: 'Supports independent bookshops' },
    { id: 'library', label: 'Check your library', href: libraryLink(book), note: 'Find a copy to borrow near you' },
  ]
}

/** The affiliate id from the build settings, if one was provided. */
export function configuredBookshopAffiliateId(): string | undefined {
  const env = (import.meta.env ?? {}) as Record<string, string | undefined>
  return cleanAffiliateId(env.VITE_BOOKSHOP_AFFILIATE_ID) || undefined
}
