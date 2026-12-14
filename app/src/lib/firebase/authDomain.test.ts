import { describe, expect, it } from 'vitest'
import { resolveAuthDomain } from './client'

describe('resolveAuthDomain', () => {
  it('keeps the configured address unless the site is open on a listed address', () => {
    expect(resolveAuthDomain('p.firebaseapp.com', undefined, 'litsync.club')).toBe('p.firebaseapp.com')
    expect(resolveAuthDomain('p.firebaseapp.com', 'litsync.club', 'p.web.app')).toBe('p.firebaseapp.com')
    expect(resolveAuthDomain('p.firebaseapp.com', 'litsync.club www.litsync.club', 'litsync.club')).toBe('litsync.club')
  })
})
