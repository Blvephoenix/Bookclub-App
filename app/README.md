# LitSync

A private home for a book club: who's in it, what they like, what you're reading and when you meet.

## What's in the app

- **Members and gift ideas** – each member's birthday (no year), favorite treats, drinks, shops, wish list and things to avoid, plus reading tastes. Gift plans on each page show the rest of the club who is getting what, and are hidden from the person they're about. Organizers can keep pages for people without an account, who take them over if they join. One profile can be used in several clubs.
- **Gift exchange** – Secret Santa sign-up and a one-tap draw that keeps couples apart and avoids repeating last time's matches; each person can see only their own.
- **Gatherings** – RSVP, "I'm bringing…", host suggestions, repeating dates, "when can you make it?" date polls, add-to-calendar, comments, a recap afterwards, email reminders and change notices.
- **Books** – live book and author search (Open Library, free; ISBN works too), current read, ratings and one-line reviews, comments with hidden spoilers, voting on the next book, year in review.
- **AI helpers** (optional, via OpenRouter) – gift ideas, discussion questions, next-book picks, quick profile setup, meeting recap. Metered per club.
- **Club tools** – shareable invite link, co-organizers, plain email-link or Google sign-in, phone-friendly layout.
- **Plans** – everything is free except extra AI requests, which are part of LitSync Pro. Subscribing is marked "coming soon" until Stripe is connected; a club can be given Pro by hand.

Going live: see [DEPLOYMENT.md](DEPLOYMENT.md). Keys for OpenRouter and Stripe live only in Google Secret Manager.

---

# LitSync

A responsive React + TypeScript web app for private, multi-club communities. Without emulator configuration it runs a clearly labeled, in-memory preview. With the local Firebase emulators enabled, Google-provider sign-in, club creation/joining, invitations, club switching, member profiles, events, shared books, reading history, and recommendations use emulator data.

## Run locally

```sh
npm ci
npm run dev
```

Without `.env.local`, a local run stays in clearly labeled preview mode with synthetic, in-memory sample content. The preview can be built with `npm run build` and served locally with `npm run preview`.

## Firebase development safeguards

To exercise authentication, club onboarding, and invitations against local Firebase emulators, copy `.env.example` to `.env.local`, then run `npm run firebase:emulators` and `npm run dev` in separate terminals. Emulator mode uses the demo project ID and Google-provider emulation; it does not use real Google OAuth credentials. Firebase Emulator UI is at `http://127.0.0.1:4000`. Run the one-shot service/security smoke check with `npm run firebase:emulators:check`; run authorization tests with `npm run firebase:rules:test`. The CLI is invoked as a pinned, development-only `npx` command and is not included in the application bundle.

Copy `.env.example` to `.env.local` only when a feature begins initializing the Firebase client. The example contains dummy emulator values, not credentials. Do not set a real Firebase project ID in a development environment.

External book lookup is opt-in. The Google Books adapter makes no request unless `VITE_GOOGLE_BOOKS_API_KEY` is explicitly set, and its mapping is covered by static fixture tests. Manual entry and the club catalog work with no network or provider key. A live key/quota needs owner approval; see `DEPLOYMENT.md`.

Real Firebase project setup, rules/functions deploys, and hosting deployment are documented as an owner checklist in `DEPLOYMENT.md`. The `deploy:*` scripts refuse empty or demo project IDs and require `FIREBASE_PROJECT_ID`; none of them have been run against a real project.

## Checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run firebase:rules:test
npm run firebase:emulators:check
```

The event lifecycle browser check runs against local emulators with `npx firebase-tools@15.37.0 emulators:exec --project demo-book-club-local --only auth,firestore,functions "node scripts/check-events-ui.mjs"`.

The books browser check runs the same way with `node scripts/check-books-ui.mjs`; it covers manual catalog entry, reading history, catalog reuse, recommendation status/notes, and metadata correction.

## Current app routes

- `/home` — preview dashboard or authenticated club home with the next gathering
- `/events`, `/events/new`, `/events/:eventId`, `/events/:eventId/edit` — upcoming/past event lists, details, and owner/admin event management
- `/members`, `/profile` — active member directory and self-editable club profile
- `/settings` — invitations, member removal, ownership transfer, and leave-club actions
- `/account` — archived-club deletion and account deletion lifecycle
- `/create-club` — in-memory in preview mode; authenticated atomic club creation in Firebase mode
- `/join` — preview placeholder or authenticated invitation redemption
- `/books` — shared reading history and the club’s reusable book catalog
- `/books/:bookId/edit` — catalog metadata correction for owners/admins or the member who added the book
- `/reading-history/new`, `/reading-history/:entryId/edit` — owner/admin reading-history records linked to catalog books
- `/recommendations` — member book suggestions with status filtering
- `/recommendations/new`, `/recommendations/:recommendationId/edit` — suggest a book (catalog reuse or manual entry) and edit its note

Events are implemented with club-member-only location visibility and no RSVP (deferred by the MVP scope). Reading history and recommendations are implemented against a club-scoped book catalog. External lookup uses a fixture-tested Google Books adapter behind the catalog-first search and remains disabled without an explicitly configured key, so manual book entry is always available. Preview/emulator data is synthetic and temporary; do not import real member information. Do not treat the current app as production-ready. A real Firebase project and live Google sign-in still require owner configuration and explicit approval.

The production build code-splits the signed-in shell, event/book workspaces, and Firebase SDK by product (auth, Firestore, Functions, support), so no single minified chunk trips Vite's 500 kB warning.

The product scope, privacy decisions, phase gates, and implementation plan live in the repository-root `BOOK_CLUB_APP_PRD.md` and `BUILD_INSTRUCTIONS.md` files.
