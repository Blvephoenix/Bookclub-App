import { describe, expect, it } from 'vitest'
import { claimReload } from './lazyPage'

describe('claimReload', () => {
  it('allows one reload, then refuses until a pause has passed so a broken page cannot loop', () => {
    const values = new Map<string, string>()
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) }
    expect(claimReload(storage, 1_000_000)).toBe(true)
    expect(claimReload(storage, 1_005_000)).toBe(false)
    expect(claimReload(storage, 1_030_000)).toBe(true)
  })
})
