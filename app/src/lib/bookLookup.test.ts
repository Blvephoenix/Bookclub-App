import { describe, expect, it, vi } from 'vitest'
import { createGoogleBooksLookup, createOpenLibraryLookup, isbnFromQuery } from './bookLookup'
import openLibraryFixture from './bookLookup.fixtures/open-library-search.json'
import fixture from './bookLookup.fixtures/google-volumes.json'

describe('Google Books lookup adapter', () => {
  it('is disabled when no API key is configured', async () => {
    const lookup = createGoogleBooksLookup()
    expect(lookup.isConfigured).toBe(false)
    await expect(lookup.search('anything')).resolves.toEqual([])
  })

  it('does not make requests for very short queries', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    try {
      const lookup = createGoogleBooksLookup({ apiKey: 'fixture-key', endpoint: 'https://example.test/books' })
      expect(await lookup.search('a')).toEqual([])
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('maps Google Books volumes into manual-entry form values', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => fixture,
    })
    vi.stubGlobal('fetch', fetchMock)
    try {
      const lookup = createGoogleBooksLookup({ apiKey: 'fixture-key', endpoint: 'https://example.test/books' })
      const results = await lookup.search('garden between')
      expect(fetchMock).toHaveBeenCalledOnce()
      expect(String(fetchMock.mock.calls[0]?.[0])).toContain('q=garden+between')
      expect(String(fetchMock.mock.calls[0]?.[0])).toContain('key=fixture-key')

      const [first] = results
      expect(first?.form).toMatchObject({
        title: 'The Garden Between',
        authors: 'Ada Example, Ben Example',
        publishedDate: '2021',
        isbn13: '9780306406157',
        provider: 'googleBooks',
        providerEditionId: 'vol-1',
        coverURL: 'https://books.example.test/garden.jpg',
      })
      expect(results.some((result) => result.sourceId === 'vol-missing-author')).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('surfaces lookup errors so the UI can fall back to manual entry', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }))
    try {
      const lookup = createGoogleBooksLookup({ apiKey: 'fixture-key', endpoint: 'https://example.test/books' })
      await expect(lookup.search('garden')).rejects.toThrow(/unavailable/i)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('Open Library lookup adapter', () => {
  it('needs no API key and maps search results into form values', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => openLibraryFixture })
    vi.stubGlobal('fetch', fetchMock)
    try {
      const lookup = createOpenLibraryLookup({ endpoint: 'https://example.test/search.json', coversBase: 'https://covers.example.test/b/id' })
      expect(lookup.isConfigured).toBe(true)
      const results = await lookup.search('garden between')
      expect(String(fetchMock.mock.calls[0]?.[0])).toContain('q=garden+between')
      expect(results).toHaveLength(2)
      expect(results[0]?.form).toMatchObject({
        title: 'The Garden Between',
        authors: 'Ada Example, Ben Example',
        publishedDate: '2021',
        pageCount: '320',
        publisher: 'Fixture Press',
        categories: 'Fiction, Friendship',
        provider: 'openLibrary',
        providerWorkId: '/works/OL100W',
        coverURL: 'https://covers.example.test/b/id/12345-M.jpg',
      })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('searches by ISBN and keeps the ISBN on the result', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => openLibraryFixture })
    vi.stubGlobal('fetch', fetchMock)
    try {
      const lookup = createOpenLibraryLookup({ endpoint: 'https://example.test/search.json' })
      const results = await lookup.search('978-0-306-40615-7')
      expect(String(fetchMock.mock.calls[0]?.[0])).toContain('q=isbn%3A9780306406157')
      expect(results[0]?.form.isbn13).toBe('9780306406157')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('suggests author names', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ docs: [{ name: 'Ada Example' }, { name: 'Ada Example' }, { name: 'Adam Sample' }, {}] }) }))
    try {
      const lookup = createOpenLibraryLookup({ authorsEndpoint: 'https://example.test/authors.json' })
      await expect(lookup.searchAuthors('ada')).resolves.toEqual(['Ada Example', 'Adam Sample'])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('recognizes ISBN-shaped queries', () => {
    expect(isbnFromQuery('0-306-40615-2')).toBe('0306406152')
    expect(isbnFromQuery('the 13 clocks')).toBe('')
  })
})
