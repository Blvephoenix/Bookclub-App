import { describe, expect, it } from 'vitest'
import {
  bookCreatePayload,
  bookInitials,
  bookYear,
  describeBookBrief,
  isBookFormComplete,
  previewBookForm,
  sortBooksByTitle,
  bookFormFromBook,
  bookIdentityKeys,
  dateToReadMonth,
  describeBook,
  emptyBookForm,
  findPossibleDuplicates,
  findReusableBook,
  matchesBookQuery,
  normalizeBookForm,
  normalizeIsbn,
  readMonthToDate,
  type BookMetadata,
  type ClubBook,
} from './books'

function book(overrides: Partial<BookMetadata> = {}): BookMetadata {
  return {
    title: 'The Garden Between',
    authors: ['Synthetic Author'],
    provider: 'manual',
    ...overrides,
  }
}

function savedBook(id: string, overrides: Partial<BookMetadata> = {}): ClubBook {
  return { id, createdBy: 'owner-a', ...book(overrides) }
}

describe('book metadata', () => {
  it('normalizes multiple authors and list fields', () => {
    const values = {
      ...emptyBookForm(),
      title: '  A  Shared   Title ',
      authors: 'Ada Example, Ben Example; Ada Example',
      categories: 'Fiction, Book club',
      pageCount: '312',
    }

    expect(normalizeBookForm(values)).toMatchObject({
      title: 'A Shared Title',
      authors: ['Ada Example', 'Ben Example'],
      categories: ['Fiction', 'Book club'],
      pageCount: 312,
      provider: 'manual',
    })
  })

  it('requires a title and at least one author', () => {
    expect(() => normalizeBookForm({ ...emptyBookForm(), title: ' ', authors: 'Author' })).toThrow(/title/i)
    expect(() => normalizeBookForm({ ...emptyBookForm(), title: 'Title', authors: ' , ' })).toThrow(/author/i)
  })

  it('accepts only complete ISBN-10 or ISBN-13 values', () => {
    expect(normalizeIsbn('978-0-306-40615-7')).toBe('9780306406157')
    expect(normalizeIsbn('0-306-40615-2')).toBe('0306406152')
    expect(normalizeIsbn('0-8044-2957-X')).toBe('080442957X')
    expect(() => normalizeIsbn('12345')).toThrow(/ISBN/)
  })

  it('rejects invalid page counts and non-web cover URLs', () => {
    expect(() => normalizeBookForm({ ...emptyBookForm(), title: 'Title', authors: 'Author', pageCount: '-3' })).toThrow(/Page count/)
    expect(() => normalizeBookForm({ ...emptyBookForm(), title: 'Title', authors: 'Author', coverURL: 'javascript:alert(1)' })).toThrow(/http/)
  })

  it('round-trips a saved book back into an editable form', () => {    const source = savedBook('book-1', {
      authors: ['Ada Example', 'Ben Example'],
      isbn13: '9780306406157',
      pageCount: 312,
      categories: ['Fiction'],
    })

    expect(bookFormFromBook(source)).toMatchObject({
      title: 'The Garden Between',
      authors: 'Ada Example, Ben Example',
      isbn13: '9780306406157',
      pageCount: '312',
      categories: 'Fiction',
    })
  })

  it('omits empty optional fields from a new Firestore record', () => {
    const payload = bookCreatePayload(normalizeBookForm({ ...emptyBookForm(), title: 'Title', authors: 'Author' }))

    expect(payload).toEqual({ title: 'Title', authors: ['Author'], provider: 'manual' })
    expect(Object.values(payload)).not.toContain(undefined)
    expect(payload).not.toHaveProperty('categories')
  })
})

describe('club catalog reuse', () => {
  it('reuses a saved book only by stable ISBN or provider identity', () => {
    const saved = savedBook('book-1', { isbn13: '9780306406157' })

    expect(findReusableBook([saved], book({ isbn13: '9780306406157' }))?.id).toBe('book-1')
    expect(findReusableBook([saved], book({ isbn13: '9780306406158' }))).toBeNull()
  })

  it('distinguishes editions that share a provider work ID but have different edition IDs', () => {
    const firstEdition = savedBook('edition-1', {
      provider: 'googleBooks',
      providerWorkId: 'work-1',
      providerEditionId: 'edition-1',
    })
    const secondEdition = savedBook('edition-2', {
      provider: 'googleBooks',
      providerWorkId: 'work-1',
      providerEditionId: 'edition-2',
    })

    expect(bookIdentityKeys(firstEdition)).toContain('googleBooks:edition:edition-1')
    expect(findReusableBook([firstEdition], secondEdition)).toBeNull()
  })

  it('surfaces title/author duplicates for review instead of silently merging', () => {
    const saved = savedBook('book-1', { title: 'The Garden Between', authors: ['Synthetic Author'] })
    const differentAuthor = book({ title: 'The Garden Between', authors: ['Someone Else'] })

    expect(findPossibleDuplicates([saved], book())).toHaveLength(1)
    expect(findPossibleDuplicates([saved], differentAuthor)).toHaveLength(0)
    expect(findPossibleDuplicates([saved], book(), 'book-1')).toHaveLength(0)
  })

  it('searches title, authors, ISBN, and categories', () => {
    const saved = savedBook('book-1', { isbn13: '9780306406157', categories: ['Fiction'] })

    expect(matchesBookQuery(saved, 'garden synthetic')).toBe(true)
    expect(matchesBookQuery(saved, '9780306406157')).toBe(true)
    expect(matchesBookQuery(saved, 'fiction')).toBe(true)
    expect(matchesBookQuery(saved, 'mystery')).toBe(false)
  })

  it('describes the bibliographic details available for a book', () => {
    expect(describeBook(book({ publishedDate: '2021', isbn13: '9780306406157' }))).toBe(
      'Synthetic Author · 2021 · ISBN 9780306406157',
    )
  })
})

describe('reading months', () => {
  it('round-trips a reading month without timezone drift', () => {
    const date = readMonthToDate('2026-01')

    expect(date.toISOString()).toBe('2026-01-01T12:00:00.000Z')
    expect(dateToReadMonth(date)).toBe('2026-01')
  })

  it('rejects malformed reading months', () => {
    expect(() => readMonthToDate('2026-13')).toThrow(/reading month/i)
    expect(() => readMonthToDate('January 2026')).toThrow(/reading month/i)
  })
})

describe('display helpers', () => {
  it('finds the year in a publication date', () => {
    expect(bookYear('2021-05-01')).toBe('2021')
    expect(bookYear('May 1999')).toBe('1999')
    expect(bookYear(undefined)).toBe('')
    expect(bookYear('unknown')).toBe('')
  })

  it('describes a book briefly without ISBN', () => {
    expect(describeBookBrief(book({ authors: ['A One', 'B Two'], publishedDate: '2020-03', isbn13: '9780306406157' }))).toBe('A One, B Two · 2020')
    expect(describeBookBrief(book())).toBe('Synthetic Author')
  })

  it('makes initials for a placeholder cover', () => {
    expect(bookInitials('the garden between us')).toBe('TGB')
    expect(bookInitials('  ')).toBe('BK')
  })

  it('sorts by title without changing the input', () => {
    const input = [savedBook('b', { title: 'Zebra' }), savedBook('a', { title: 'Apple' })]
    expect(sortBooksByTitle(input).map((entry) => entry.id)).toEqual(['a', 'b'])
    expect(input[0].id).toBe('b')
  })

  it('previews an incomplete form without throwing', () => {
    const preview = previewBookForm({ ...emptyBookForm('openLibrary'), title: ' ', coverURL: 'not a url', isbn13: '12' })
    expect(preview).toEqual({ title: 'Untitled book', authors: ['Unknown author'], publishedDate: undefined, coverURL: undefined, provider: 'openLibrary' })
    expect(previewBookForm({ ...emptyBookForm(), title: 'Real', authors: 'Ann Writer' }).title).toBe('Real')
  })

  it('knows when a form is ready to save', () => {
    expect(isBookFormComplete(emptyBookForm())).toBe(false)
    expect(isBookFormComplete({ ...emptyBookForm(), title: 'Real', authors: 'Ann Writer' })).toBe(true)
    expect(isBookFormComplete({ ...emptyBookForm(), title: 'Real', authors: 'Ann Writer', isbn13: '123' })).toBe(false)
  })
})
