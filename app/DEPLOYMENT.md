# Firebase setup and deployment checklist

This document is the owner-facing checklist for taking the app from local
emulators to a real Firebase project. **Nothing here has been executed.** No
real Firebase project, live Google OAuth provider, provider quota/billing, or
hosting deployment is configured. Each section requires the owner's explicit
approval and console access.

The app stays in clearly labeled preview mode until real client configuration is
provided. The emulator demo project (`demo-book-club-local`) is for local tests
only and must never be deployed to.

## 0. Before you start

- Choose one Firebase project for staging first (for example
  `book-club-staging`), then a separate project for production later.
- Confirm you can sign in to the [Firebase Console](https://console.firebase.google.com/)
  and the [Google Cloud Console](https://console.cloud.google.com/) for the
  account that owns the project.
- Decide the hosting domain(s), such as `book-club.example.com`.
- Review the product/privacy decisions in `../BOOK_CLUB_APP_PRD.md` and
  `../BUILD_INSTRUCTIONS.md`.
- Do not import real club or member data during setup. Use synthetic data.

## 1. Create and configure the Firebase project

1. In the Firebase Console, create the staging project.
2. Add a **Web app** to the project and copy its config values.
3. Enable **Authentication → Sign-in method → Google**. This is a live Google
   OAuth provider; review the consent screen branding and support email.
4. Under **Authentication → Settings → Authorized domains**, add your hosting
   domain(s) and localhost only for local testing.
5. Create a **Firestore Database** in production mode, choosing the region the
   owner approves.
6. Enable **Cloud Functions** (the app targets Node.js 22) and confirm the
   project's billing/quotas are acceptable. Functions and external lookups can
   incur cost.
7. Copy `.env.production.example` to `.env.production.local` (never commit it)
   and fill in the Web app values. Keep `VITE_FIREBASE_USE_EMULATORS=false`.
8. Build with the production values and confirm the app reaches the real
   sign-in screen before deploying:

   ```sh
   npm run build
   npm run preview
   ```

9. Required initial data: create the first real club through the app as the
   owner after sign-in. Do not pre-seed real member data.

## 2. Deploy security rules and indexes

The Firestore rules are fail-closed and were verified against local emulators.
Deploy them before any hosting release:

```powershell
# PowerShell (Windows)
$env:FIREBASE_PROJECT_ID = "your-staging-project"
npm run deploy:firestore
```

```sh
# macOS/Linux
FIREBASE_PROJECT_ID=your-staging-project npm run deploy:firestore
```

The safe wrapper (`scripts/deploy.mjs`) refuses empty, `demo-`, and
`demo-book-club-local` project IDs. It also prints the approval reminder before
running the Firebase CLI.

After the first deploy, open **Firestore → Rules** in the console and confirm
the rules match `firestore.rules`.

## 3. Deploy Cloud Functions

```powershell
# PowerShell (Windows)
$env:FIREBASE_PROJECT_ID = "your-staging-project"
npm run deploy:functions
```

This builds the Functions package (`functions/`) and deploys the trusted
callables used for club creation, invitations, and membership lifecycle actions.
Confirm in the console that the Functions runtime reports Node.js 22.

Notes:

- The local Functions emulator may run on a newer host Node version than the
  deployed Node.js 22 runtime. That local warning is expected; the deploy target
  remains Node.js 22.
- Cloud Functions require the Blaze (pay-as-you-go) plan in the chosen project.
  Confirm budgets/quotas with the owner first.

## 4. Deploy hosting

```powershell
# PowerShell (Windows)
$env:FIREBASE_PROJECT_ID = "your-staging-project"
npm run build
npm run deploy:hosting
```

`firebase.json` already configures `dist` as the hosting root and rewrites all
paths to `index.html` for the single-page app. Build first if you have not:

```sh
# macOS/Linux
npm run build
FIREBASE_PROJECT_ID=your-staging-project npm run deploy:hosting
```

Then verify on the deployed URL:

- Google sign-in completes with an account you control.
- Creating a synthetic club, inviting a second synthetic account, joining,
  switching clubs, and the event/book flows work.
- A non-member cannot read another club's data (rules remain fail-closed).
- Event locations are visible only to active members.

If you later add a custom domain, register it in Firebase Hosting **and** add it
to Authentication authorized domains.

## 5. Optional external book lookup

External lookup is implemented with a Google Books adapter and fixture tests,
but it is disabled unless `VITE_GOOGLE_BOOKS_API_KEY` is set at build time.
Manual entry and the club catalog work without any network access.

Before enabling it:

1. Review Google Books API terms, attribution, cover-image usage, and quota.
2. Decide whether to use a restricted browser key or a server-side proxy.
3. Set the key only in the approved environment, then rebuild and redeploy.
4. Confirm the UI still falls back to manual entry when the provider fails.

Do not enable billing or a paid quota without explicit owner approval.

## 6. Rollback and safety

- Keep the previous hosting release in Firebase Hosting's release history.
- Rules and Functions deploy independently, so a bad frontend release can be
  rolled back without reverting security rules.
- Never deploy with `.env.local` (emulator values) or the demo project ID.
- Keep real club/member data out of test projects.
