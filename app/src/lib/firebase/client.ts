import { getApps, initializeApp, type FirebaseApp } from 'firebase/app'
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check'
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions'

export type FirebaseServices = {
  app: FirebaseApp
  auth: Auth
  firestore: Firestore
  functions: Functions
}

export type FirebaseClientEnv = {
  DEV: boolean
  VITE_FIREBASE_API_KEY?: string
  VITE_FIREBASE_AUTH_DOMAIN?: string
  VITE_FIREBASE_PROJECT_ID?: string
  VITE_FIREBASE_APP_ID?: string
  VITE_FIREBASE_USE_EMULATORS?: string
  VITE_FIREBASE_EMULATOR_HOST?: string
  /** reCAPTCHA v3 site key. When set (and not on emulators) App Check is turned on. */
  VITE_RECAPTCHA_SITE_KEY?: string
  /** Space-separated site addresses that handle Google sign-in themselves, e.g. `litsync.club`. */
  VITE_SAME_SITE_AUTH_HOSTS?: string
}

// Ports match the `emulators` block in firebase.json.
const EMULATOR_PORTS = { auth: 9099, firestore: 8080, functions: 5001 }

let cached: FirebaseServices | null = null

/**
 * Picks the address that handles Google sign-in. When the site is open on one
 * of its own listed addresses, sign-in stays on that address: the sign-in
 * window shows the site's name, and phones can sign in without a pop-up.
 * Each listed address needs `https://<address>/__/auth/handler` registered as
 * a redirect address on the project's Google sign-in client first.
 */
export function resolveAuthDomain(configured: string, sameSiteHosts: string | undefined, hostname: string): string {
  const hosts = (sameSiteHosts ?? '').split(/[\s,]+/).filter(Boolean)
  return hosts.includes(hostname) ? hostname : configured
}

/**
 * Builds the Firebase client from Vite environment values. Throws a readable
 * error when configuration is incomplete so the UI can show a setup message
 * instead of failing later with an opaque SDK error.
 */
export function getFirebaseServices(env: FirebaseClientEnv): FirebaseServices {
  if (cached) return cached

  const config = {
    apiKey: env.VITE_FIREBASE_API_KEY?.trim() ?? '',
    authDomain: resolveAuthDomain(env.VITE_FIREBASE_AUTH_DOMAIN?.trim() ?? '', env.VITE_SAME_SITE_AUTH_HOSTS, typeof window === 'undefined' ? '' : window.location.hostname),
    projectId: env.VITE_FIREBASE_PROJECT_ID?.trim() ?? '',
    appId: env.VITE_FIREBASE_APP_ID?.trim() ?? '',
  }
  const missing = Object.entries(config).filter(([, value]) => !value).map(([key]) => key)
  if (missing.length > 0) {
    throw new Error(`Firebase configuration is incomplete (missing ${missing.join(', ')}). Check the app's environment file.`)
  }

  const useEmulators = env.VITE_FIREBASE_USE_EMULATORS?.trim().toLowerCase() === 'true'
  // Local development must never reach a real project.
  if (env.DEV && !useEmulators) {
    throw new Error('Local development only runs against the Firebase emulators. Set VITE_FIREBASE_USE_EMULATORS=true.')
  }

  const app = getApps()[0] ?? initializeApp(config)
  const appCheckKey = env.VITE_RECAPTCHA_SITE_KEY?.trim()
  if (appCheckKey && !useEmulators) {
    // App Check proves requests come from this site, which blocks scripted abuse.
    initializeAppCheck(app, { provider: new ReCaptchaV3Provider(appCheckKey), isTokenAutoRefreshEnabled: true })
  }
  const auth = getAuth(app)
  const firestore = getFirestore(app)
  const functions = getFunctions(app)

  if (useEmulators) {
    const host = env.VITE_FIREBASE_EMULATOR_HOST?.trim() || '127.0.0.1'
    connectAuthEmulator(auth, `http://${host}:${EMULATOR_PORTS.auth}`, { disableWarnings: true })
    connectFirestoreEmulator(firestore, host, EMULATOR_PORTS.firestore)
    connectFunctionsEmulator(functions, host, EMULATOR_PORTS.functions)
  }

  cached = { app, auth, firestore, functions }
  return cached
}
