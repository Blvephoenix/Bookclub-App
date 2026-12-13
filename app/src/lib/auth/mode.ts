/**
 * Decides whether the app should show the synthetic, in-memory preview instead
 * of talking to Firebase.
 *
 * - Local development only ever talks to the emulators, so anything other than
 *   an explicit `VITE_FIREBASE_USE_EMULATORS=true` stays in preview mode.
 * - A production build with no Firebase configuration at all (the flag is
 *   unset) also stays in preview mode. Real builds set the flag to `false`.
 */
export function shouldUsePreviewMode(isDev: boolean, useEmulators: string | undefined): boolean {
  const flag = useEmulators?.trim().toLowerCase() ?? ''
  if (isDev) return flag !== 'true'
  return flag === ''
}
