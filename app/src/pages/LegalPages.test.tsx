import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { LegalPage, legalDocumentAt } from './LegalPages'

describe('legal pages', () => {
  it.each(['/privacy', '/terms', '/privacy/'])('names the company and a way to reach it at %s', (path) => {
    render(<MemoryRouter><LegalPage document={legalDocumentAt(path)!} /></MemoryRouter>)
    expect(screen.getAllByText(/Skwirls Ventures LLC/).length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'support@skwirls.com' })).toHaveAttribute('href', 'mailto:support@skwirls.com')
    expect(document.body.textContent).not.toMatch(/\[[A-Z ]+\]|undefined/)
  })
  it('leaves every other address alone', () => {
    expect(legalDocumentAt('/home')).toBeNull()
  })
})
