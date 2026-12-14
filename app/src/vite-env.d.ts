/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY: string
  readonly VITE_FIREBASE_AUTH_DOMAIN: string
  readonly VITE_FIREBASE_PROJECT_ID: string
  readonly VITE_FIREBASE_APP_ID: string
  readonly VITE_FIREBASE_USE_EMULATORS: string
  readonly VITE_FIREBASE_EMULATOR_HOST?: string
  readonly VITE_GOOGLE_BOOKS_API_KEY?: string
  readonly VITE_SAME_SITE_AUTH_HOSTS?: string
  readonly VITE_RECAPTCHA_SITE_KEY?: string
  readonly VITE_BOOKSHOP_AFFILIATE_ID?: string
  readonly VITE_PRO_PRICE_LABEL?: string
}
