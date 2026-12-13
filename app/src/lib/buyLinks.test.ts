import { describe, expect, it } from 'vitest'
import { bookSearchText, bookshopLink, buyLinksForBook, libraryLink } from './buyLinks'

const book = { title: 'The Garden Between', authors: ['Ada Example', 'Ben Example'], isbn13: '978-0-306-40615-7' }

describe('buy links', () => {
  it('builds a search phrase from the title and first author', () => {
    expect(bookSearchText(book)).toBe('The Garden Between Ada Example')
    expect(bookSearchText({ title: ' Solo ', authors: [] })).toBe('Solo')
  })

  it('links straight to the book when an affiliate id and ISBN-13 exist', () => {
    expect(bookshopLink(book, 'litsync')).toBe('https://bookshop.org/a/litsync/9780306406157')
  })

  it('falls back to a Bookshop.org search', () => {
    expect(bookshopLink(book)).toBe('https://bookshop.org/search?keywords=9780306406157')
    expect(bookshopLink({ title: 'Tom & Jerry?', authors: ['A. Writer'] }, 'litsync'))
      .toBe('https://bookshop.org/search?keywords=Tom%20%26%20Jerry%3F%20A.%20Writer')
  })

  it('ignores an affiliate id that could break the link', () => {
    expect(bookshopLink(book, 'bad/id')).toBe('https://bookshop.org/search?keywords=9780306406157')
    expect(bookshopLink(book, '   ')).toBe('https://bookshop.org/search?keywords=9780306406157')
  })

  it('builds a library search, preferring an ISBN', () => {
    expect(libraryLink(book)).toBe('https://www.worldcat.org/search?q=9780306406157')
    expect(libraryLink({ title: 'Solo', authors: ['Ann Writer'], isbn10: '0-306-40615-2' })).toBe('https://www.worldcat.org/search?q=0306406152')
    expect(libraryLink({ title: 'Solo', authors: ['Ann Writer'] })).toBe('https://www.worldcat.org/search?q=Solo%20Ann%20Writer')
  })

  it('returns both links with plain labels', () => {
    const links = buyLinksForBook(book)
    expect(links.map((link) => link.id)).toEqual(['bookshop', 'library'])
    expect(links.every((link) => link.href.startsWith('https://'))).toBe(true)
  })
})
