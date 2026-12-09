import { describe, expect, it, vi } from 'vitest'
import { createGoogleBooksLookup } from './bookLookup'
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
