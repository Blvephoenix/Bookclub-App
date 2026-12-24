import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  GoogleAuthProvider,
  isSignInWithEmailLink,
  onAuthStateChanged,
  getRedirectResult,
  reauthenticateWithPopup,
  reauthenticateWithRedirect,
  signInWithRedirect,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth'
import { getFirebaseServices, type FirebaseServices } from '../firebase/client'
import { readInviteFromLocation, rememberPendingInvite } from '../invitations'
import { shouldUsePreviewMode } from './mode'

export type ReadyAuthSession = {
  mode: 'ready'
  user: User | null
  services: FirebaseServices
  actionError: string | null
  signInWithGoogle: () => Promise<void>
  reauthenticateWithGoogle: () => Promise<void>
  /** Emails a one-time sign-in link. Resolves true when the email was sent. */
  sendEmailLink: (email: string, invite?: string) => Promise<boolean>
  /**
   * 'none' — normal page load. 'needs-email' — the person opened a sign-in link
   * on a different device, so we must ask which email it was sent to.
   * 'working' — finishing the sign-in.
   */
  emailLinkState: 'none' | 'needs-email' | 'working'
  completeEmailLink: (email: string) => Promise<void>
  /** Saves the person's name on their account (email-link accounts start without one). */
  setDisplayName: (name: string) => Promise<void>
  signOut: () => Promise<void>
}

export type AuthSession =
  | { mode: 'loading' }
  | { mode: 'preview' }
  | { mode: 'error'; message: string }
  | ReadyAuthSession

type Setup =
  | { kind: 'preview' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; services: FirebaseServices }

const EMAIL_KEY = 'litsync.emailForSignIn'

function resolveSetup(): Setup {
  if (shouldUsePreviewMode(import.meta.env.DEV, import.meta.env.VITE_FIREBASE_USE_EMULATORS)) return { kind: 'preview' }
  try {
    return { kind: 'ready', services: getFirebaseServices(import.meta.env) }
  } catch (cause) {
    return { kind: 'error', message: cause instanceof Error ? cause.message : 'Firebase could not be started.' }
  }
}

/**
 * Phones and tablets lose the original tab when a sign-in pop-up closes, so they
 * sign in within the same tab instead. That only works when this site's own
 * address handles sign-in; otherwise the pop-up is the reliable option.
 */
function shouldSignInWithoutPopup(authDomain: string | undefined): boolean {
  if (typeof window === 'undefined' || authDomain !== window.location.hostname) return false
  return window.matchMedia?.('(pointer: coarse)').matches === true
}

function signInErrorMessage(cause: unknown): string | null {
  const code = typeof cause === 'object' && cause !== null && 'code' in cause ? String(cause.code) : ''
  // Closing the popup is a choice, not an error worth showing.
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return null
  if (code === 'auth/popup-blocked') return 'Your browser blocked the sign-in window. Allow pop-ups for this site, or use the email option below.'
  if (code === 'auth/network-request-failed') return 'Could not reach the sign-in service. Check your connection and try again.'
  if (code === 'auth/user-mismatch') return 'Sign in with the same account you are currently using.'
  if (code === 'auth/invalid-email') return 'That email address does not look right. Please check it.'
  if (code === 'auth/invalid-action-code' || code === 'auth/expired-action-code') return 'That sign-in link has expired or was already used. Ask for a new one below.'
  if (code === 'auth/operation-not-allowed') return 'This sign-in option is not switched on yet.'
  if (code === 'auth/too-many-requests' || code === 'auth/quota-exceeded') return 'Too many attempts. Please wait a few minutes and try again.'
  return 'Sign-in did not finish. Please try again.'
}

function readStoredEmail(): string {
  try { return window.localStorage.getItem(EMAIL_KEY) ?? '' } catch { return '' }
}

function clearSignInLinkFromUrl() {
  // Remove the one-time code from the address bar and browser history.
  window.history.replaceState(null, '', '/')
}

export function useAuthSession(): AuthSession {
  const [setup] = useState(resolveSetup)
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [actionError, setActionError] = useState<string | null>(null)
  const services = setup.kind === 'ready' ? setup.services : null
  const [emailLinkState, setEmailLinkState] = useState<ReadyAuthSession['emailLinkState']>(() => {
    if (setup.kind !== 'ready' || !isSignInWithEmailLink(setup.services.auth, window.location.href)) return 'none'
    return readStoredEmail() ? 'working' : 'needs-email'
  })
  // Bumped after profile edits, because Firebase mutates the same User object in place.
  const [, setProfileVersion] = useState(0)

  useEffect(() => {
    if (!services) return
    // Reports a problem from a same-tab Google sign-in after the page comes back.
    getRedirectResult(services.auth).catch((cause) => setActionError(signInErrorMessage(cause)))
  }, [services])

  useEffect(() => {
    if (!services) return
    return onAuthStateChanged(services.auth, (current) => setUser(current), () => setUser(null))
  }, [services])

  const completeEmailLink = useCallback(async (email: string) => {
    if (!services) return
    setActionError(null)
    setEmailLinkState('working')
    try {
      await signInWithEmailLink(services.auth, email.trim(), window.location.href)
      rememberPendingInvite(readInviteFromLocation())
      try { window.localStorage.removeItem(EMAIL_KEY) } catch { /* optional */ }
      clearSignInLinkFromUrl()
      setEmailLinkState('none')
    } catch (cause) {
      const code = typeof cause === 'object' && cause !== null && 'code' in cause ? String(cause.code) : ''
      setActionError(signInErrorMessage(cause))
      if (code === 'auth/invalid-email') {
        setEmailLinkState('needs-email')
      } else {
        clearSignInLinkFromUrl()
        setEmailLinkState('none')
      }
    }
  }, [services])

  // Same-device case: we remembered the email, so finish signing in right away.
  useEffect(() => {
    const stored = readStoredEmail()
    if (services && emailLinkState === 'working' && stored && isSignInWithEmailLink(services.auth, window.location.href)) {
      void completeEmailLink(stored)
    }
    // Runs once on load; later transitions are driven by completeEmailLink itself.
  }, [services])

  const signInWithGoogle = useCallback(async () => {
    if (!services) return
    setActionError(null)
    try {
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      if (shouldSignInWithoutPopup(services.auth.config.authDomain)) {
        // The whole tab goes to Google and comes straight back, so nothing is left behind to find.
        await signInWithRedirect(services.auth, provider)
        return
      }
      await signInWithPopup(services.auth, provider)
    } catch (cause) {
      setActionError(signInErrorMessage(cause))
    }
  }, [services])

  const sendEmailLink = useCallback(async (email: string, invite = '') => {
    if (!services) return false
    setActionError(null)
    const address = email.trim()
    try {
      await sendSignInLinkToEmail(services.auth, address, {
        // The invitation goes along in the link, so it still works when the email is opened on another device.
        url: `${window.location.origin}/finish-sign-in${invite ? `?${new URLSearchParams({ invite })}` : ''}`,
        handleCodeInApp: true,
      })
      try { window.localStorage.setItem(EMAIL_KEY, address) } catch { /* they will be asked for it again */ }
      return true
    } catch (cause) {
      setActionError(signInErrorMessage(cause))
      return false
    }
  }, [services])

  const reauthenticateWithGoogle = useCallback(async () => {
    if (!services?.auth.currentUser) return
    setActionError(null)
    try {
      if (shouldSignInWithoutPopup(services.auth.config.authDomain)) {
        await reauthenticateWithRedirect(services.auth.currentUser, new GoogleAuthProvider())
        return
      }
      await reauthenticateWithPopup(services.auth.currentUser, new GoogleAuthProvider())
    } catch (cause) {
      setActionError(signInErrorMessage(cause))
    }
  }, [services])

  const setDisplayName = useCallback(async (name: string) => {
    const current = services?.auth.currentUser
    if (!current) return
    await updateProfile(current, { displayName: name.trim().slice(0, 80) })
    // Refresh the ID token so Cloud Functions see the new name straight away.
    await current.getIdToken(true)
    setProfileVersion((value) => value + 1)
  }, [services])

  const signOut = useCallback(async () => {
    if (!services) return
    setActionError(null)
    await firebaseSignOut(services.auth)
  }, [services])

  return useMemo<AuthSession>(() => {
    if (setup.kind === 'preview') return { mode: 'preview' }
    if (setup.kind === 'error') return { mode: 'error', message: setup.message }
    if (user === undefined) return { mode: 'loading' }
    return {
      mode: 'ready', user, services: setup.services, actionError, signInWithGoogle, reauthenticateWithGoogle,
      sendEmailLink, emailLinkState, completeEmailLink, setDisplayName, signOut,
    }
  }, [actionError, completeEmailLink, emailLinkState, reauthenticateWithGoogle, sendEmailLink, setDisplayName, setup, signInWithGoogle, signOut, user])
}
