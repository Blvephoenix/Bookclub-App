import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth'
import { getFirebaseServices, type FirebaseServices } from '../firebase/client'
import { shouldUsePreviewMode } from './mode'

export type AuthSession =
  | { mode: 'loading' }
  | { mode: 'preview' }
  | { mode: 'error'; message: string }
  | {
    mode: 'ready'
    user: User | null
    services: FirebaseServices
    actionError: string | null
    signInWithGoogle: () => Promise<void>
    reauthenticateWithGoogle: () => Promise<void>
    signOut: () => Promise<void>
  }

type Setup =
  | { kind: 'preview' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; services: FirebaseServices }

function resolveSetup(): Setup {
  if (shouldUsePreviewMode(import.meta.env.DEV, import.meta.env.VITE_FIREBASE_USE_EMULATORS)) return { kind: 'preview' }
  try {
    return { kind: 'ready', services: getFirebaseServices(import.meta.env) }
  } catch (cause) {
    return { kind: 'error', message: cause instanceof Error ? cause.message : 'Firebase could not be started.' }
  }
}

function signInErrorMessage(cause: unknown): string | null {
  const code = typeof cause === 'object' && cause !== null && 'code' in cause ? String(cause.code) : ''
  // Closing the popup is a choice, not an error worth showing.
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return null
  if (code === 'auth/popup-blocked') return 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.'
  if (code === 'auth/network-request-failed') return 'Could not reach the sign-in service. Check your connection and try again.'
  if (code === 'auth/user-mismatch') return 'Sign in with the same Google account you are currently using.'
  return 'Sign-in did not finish. Please try again.'
}

export function useAuthSession(): AuthSession {
  const [setup] = useState(resolveSetup)
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [actionError, setActionError] = useState<string | null>(null)
  const services = setup.kind === 'ready' ? setup.services : null

  useEffect(() => {
    if (!services) return
    return onAuthStateChanged(services.auth, (current) => setUser(current), () => setUser(null))
  }, [services])

  const signInWithGoogle = useCallback(async () => {
    if (!services) return
    setActionError(null)
    try {
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      await signInWithPopup(services.auth, provider)
    } catch (cause) {
      setActionError(signInErrorMessage(cause))
    }
  }, [services])

  const reauthenticateWithGoogle = useCallback(async () => {
    if (!services?.auth.currentUser) return
    setActionError(null)
    try {
      await reauthenticateWithPopup(services.auth.currentUser, new GoogleAuthProvider())
    } catch (cause) {
      setActionError(signInErrorMessage(cause))
    }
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
    return { mode: 'ready', user, services: setup.services, actionError, signInWithGoogle, reauthenticateWithGoogle, signOut }
  }, [actionError, reauthenticateWithGoogle, setup, signInWithGoogle, signOut, user])
}
