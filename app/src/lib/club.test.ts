import { describe, expect, it } from 'vitest'
import { friendlyError } from './club'

describe('friendlyError', () => {
  it('shows the server’s own words without the status code the SDK adds', () => {
    const cause = { code: 'functions/failed-precondition', message: 'Ask the club organizer for a new one. [400]' }
    expect(friendlyError(cause, 'fallback')).toBe('Ask the club organizer for a new one.')
  })
  it('hides technical messages', () => {
    expect(friendlyError({ code: 'functions/internal', message: 'INTERNAL [500]' }, 'Please try again.')).toBe('Please try again.')
    expect(friendlyError({ code: 'functions/unavailable', message: 'unavailable' }, 'x')).toMatch(/connection dropped/)
  })
})
