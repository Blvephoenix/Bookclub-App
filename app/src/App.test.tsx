import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'jest-axe'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { FirebaseSessionGate } from './FirebaseWorkspace'
import { PreviewApp } from './App'
import type { AuthSession } from './lib/auth/useAuthSession'
import type { FirebaseServices } from './lib/firebase/client'
import { buildInvitationUrl, extractInviteToken } from './lib/invitations'

function renderApp(path = '/home') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PreviewApp />
    </MemoryRouter>,
  )
}

describe('app shell', () => {
  it('labels the sample workspace as preview content', () => {
    renderApp()

    expect(screen.getByRole('link', { name: 'LitSync home' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Preview mode')
    expect(screen.getByText(/nothing is saved yet/i)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /good stories are better together/i })).toBeInTheDocument()
  })

  it('renders section routes and keeps navigation accessible', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.click(screen.getByRole('link', { name: 'Members' }))

    expect(screen.getByRole('heading', { name: 'Your people' })).toBeInTheDocument()
    expect(screen.getAllByText('SYNTHETIC PROFILE')).toHaveLength(3)
  })

  it('supports keyboard access to the skip link and club switcher', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.tab()
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveFocus()
    await user.tab()
    await user.tab()
    expect(screen.getByRole('combobox', { name: 'Your clubs' })).toHaveFocus()
  })

  it('has no automated accessibility violations on the home page', async () => {
    const { container } = renderApp()
    const results = await axe(container)

    expect(results.violations).toEqual([])
  })

  it('creates only a temporary preview club in the local shell', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.click(screen.getByRole('link', { name: /create a club/i }))
    await user.type(screen.getByRole('textbox', { name: 'Club name' }), 'Test Night Readers')
    await user.click(screen.getByRole('button', { name: 'Create preview club' }))

    expect(screen.getByRole('heading', { name: /good stories are better together/i })).toBeInTheDocument()
    expect((screen.getByRole('combobox', { name: 'Your clubs' }) as HTMLSelectElement).value).toMatch(/^preview-/)
    expect(screen.getByRole('status')).toHaveTextContent('Preview mode')
    expect(screen.getByText(/saved anywhere/i)).toBeInTheDocument()
  })

  it('offers Google sign-in when a signed-out user follows a private invite', async () => {
    const user = userEvent.setup()
    const signInWithGoogle = vi.fn().mockResolvedValue(undefined)
    const session: AuthSession = {
      mode: 'ready',
      user: null,
      services: {} as FirebaseServices,
      actionError: null,
      signInWithGoogle,
      reauthenticateWithGoogle: vi.fn().mockResolvedValue(undefined),
      signOut: vi.fn().mockResolvedValue(undefined),
      sendEmailLink: vi.fn().mockResolvedValue(true),
      emailLinkState: 'none',
      completeEmailLink: vi.fn().mockResolvedValue(undefined),
      setDisplayName: vi.fn().mockResolvedValue(undefined),
    }

    render(
      <MemoryRouter initialEntries={['/join?invite=synthetic-invite-token']}>
        <FirebaseSessionGate session={session} />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'Your club saved you a seat.' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /continue with google/i }))
    expect(signInWithGoogle).toHaveBeenCalledOnce()
  })

  it('keeps raw invitation tokens in URL fragments rather than query strings', () => {
    const link = buildInvitationUrl('https://bookclub.example', 'synthetic-secret-token')
    const parsed = new URL(link)

    expect(parsed.pathname).toBe('/join')
    expect(parsed.search).toBe('')
    expect(extractInviteToken(link)).toBe('synthetic-secret-token')
  })
})
