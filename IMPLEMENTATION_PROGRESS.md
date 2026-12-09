# Implementation Progress

**Status:** Build authorized; Phases 0–5 and Phase 5, Steps 5.1–5.2 passed using local emulators; deployment prep is ready for owner review. No real Firebase project, production service, or live Google OAuth provider is connected.  
**Source of truth:** `BOOK_CLUB_APP_PRD.md` and `BUILD_INSTRUCTIONS.md`.  
**Updated:** 2026-12-04

## Approved product decisions

The owner approved the proposed MVP defaults on 2026-12-02:

- Multi-club platform direction: signed-in users can create private clubs and belong to multiple clubs; no public club/member discovery.
- Existing clubs are joined by invitation. A club creator enters the club name and becomes its owner through trusted atomic creation.
- The product operator does not need Becca’s club name or member list to build or test. Use synthetic test clubs/members/books; Becca creates her own club after launch.
- Member location is optional and broad (city/area or preferred meetup area); no home address or live location.
- Admins manage events and official reading-history records; members edit their own profile and submit recommendations.
- Defer RSVP in the first MVP.
- Recommendations have statuses; no voting in the MVP.
- No Secret Santa matching, exchange assignments, or shipping addresses in the MVP.
- Google Books lookup with manual book entry; no paid quota/billing without approval.
- Use development/staging first; production deployment requires separate explicit approval.
- Keep “Book Club Companion” as a placeholder and use neutral styling.
- Member leaves a club: remove that club membership/profile and access; preserve shared records with attribution anonymized as “Former member.” Account deletion removes the account/memberships across all clubs and anonymizes retained contributions.
- Owner leaves a club: transfer ownership to an active member first when others remain. If no members remain, archive; permanent deletion is a separate explicit owner action.

## Phase 0 discovery

- Project directory contained `Audio Message.amr`, `BOOK_CLUB_APP_PRD.md`, and `BUILD_INSTRUCTIONS.md` at inspection time.
- No application source/package files were present.
- No `AGENTS.md` instruction files were found.
- This directory is not a git repository (confirmed by environment metadata); the `git` command is also unavailable in this environment. Git-based status/diff checks cannot currently be run.
- No files were overwritten during discovery.

## Product direction update

- On 2026-12-02, the owner shared a new direction from their dad: make the app a reusable multi-club platform with self-service club creation, synthetic test data, and customer-created club names. The PRD and build instructions were updated to reflect this direction.
- App branding remains separate from customer club names; no final app name has been selected.
- The owner initially paused implementation, then explicitly authorized building on 2026-12-02; work remains gated by Phase 0 decisions and phase checks.
- On 2026-12-02, the owner requested type-ahead book lookup that imports real bibliographic details and lets the club reuse saved books. The PRD and build instructions now specify local-club-catalog-first search, Google Books API as the initial external provider, reusable club-scoped book records, manual fallback, provider/cover terms review, and synthetic-fixture tests.
- Provider research used the official [Google Books API guide](https://developers.google.com/books/docs/v1/using) and [Open Library API guidance](https://openlibrary.org/developers/api). Google Books is the recommended first provider; Open Library is an optional future candidate with usage constraints.
- On 2026-12-02, the owner explicitly authorized building. The required deletion/attribution and owner lifecycle policies were then confirmed and recorded above.

## Gate status

| Phase/step | Status | Evidence / notes |
|---|---|---|
| Phase 0, Step 0.1 — repository/instruction discovery | PASS with environment limitation | Files and instructions inspected; no source code or AGENTS.md; git unavailable and no git repository. |
| Phase 0, Step 0.2 — resolve MVP choices | PASS | Owner confirmed anonymized retained contributions on member/account deletion and transfer-or-archive ownership behavior on 2026-12-02; decisions are recorded in the PRD and build instructions. |
| Phase 0 exit gate | PASS | Product defaults and required privacy/ownership decisions are recorded. Owner explicitly authorized building on 2026-12-02. Repository had no application; Git is unavailable and remains an environment limitation. |
| Phase 1, Step 1.1 — stack and app foundation | PASS | React 19 + TypeScript + Vite 8 scaffold under `app/`; npm scripts and Vitest configured; clean install, lint, typecheck, test runner, and production build passed. |
| Phase 1, Step 1.2 — app shell and UX foundation | PASS | Responsive routes, sample/demo labels, club selector/create/join previews, keyboard route checks, and axe scan. Final checks: `npm ci`, lint, typecheck, tests (5/5), build all passed. Production preview returned HTTP 200; Chrome screenshots at 1440×1100 and 390×844 inspected; mobile document width matched viewport. |
| Phase 1 exit gate | PASS | App shell works with synthetic preview data; mobile/desktop responsiveness and basic accessibility verified; no Firebase credentials/services configured. |
| Phase 2, Steps 2.1–2.3 | PASS | Firebase client guards, tenant-aware rules, Google sign-in, atomic club creation, invitation lifecycle, and club switcher passed emulator checks. |
| Phase 2 SECURITY GATE | PASS (emulator) | Cross-club isolation, role checks, invitation secrecy, and fail-closed rules test on local emulators; real project/provider setup remains an approval gate. |
| Phase 3, Steps 3.1–3.2 | PASS | Club member directory, self-editable broad profiles, member removal/self-leave, owner transfer/archive, archived-club deletion, and account deletion passed emulator and browser checks. |
| Phase 4, Step 4.1 — event lifecycle | PASS | Admin-only create/edit/cancel/restore/delete, validation, canonical timestamps, timezone/DST handling, and privacy copy implemented; rules and smoke checks pass. |
| Phase 4, Step 4.2 — event list/detail | PASS | Upcoming/past lists, event detail, empty/loading/error states, cancelled-event styling, dashboard next-event summary, and mobile-friendly layout verified. RSVP remains deferred by the approved MVP scope. |
| Phase 4 exit gate | PASS | Only owner/admin can manage events; active members can list and open events; location detail is club-member-only and absent from public metadata; timezone/cancellation behavior matches the recorded choices. |
| Phase 5, Step 5.1 — shared book catalog and manual entry | PASS | Club-scoped book metadata with ISBN/provider identity, exact-reuse lookup, possible-duplicate review, manual entry/edit, reading-history records, and member/admin recommendations implemented. Rules, unit, emulator smoke, and browser checks pass. |
| Phase 5, Step 5.2 — external book lookup adapter | PASS (fixture-tested, opt-in) | Google Books adapter maps volumes to reusable catalog form values, is disabled without an explicit key, and falls back to manual entry on errors. Fixture unit tests pass; no live key/quota/billing used. |
| Phase 5 exit gate | PASS (emulator) | Catalog-first search, manual fallback, reading history, and recommendations are complete. Live provider credentials and production data remain owner-approval gates. |
| Deployment prep (#1/#3/#4) | PREPARED, NOT EXECUTED | Added `DEPLOYMENT.md`, `.env.production.example`, and guarded `deploy:*` scripts. No real project, rules/functions deploy, or hosting deploy was performed. |

## Checks run

- Directory inventory: passed.
- `AGENTS.md` discovery: passed (none found).
- `git status --short --branch`: could not run because `git` is not installed; environment reports this directory is not a git repository.

## Current step

Phase 5, Step 5.2 — external book lookup adapter. Runtime: Node v24.19.0, npm 11.17.0. Git is unavailable and the directory is not a Git repository. No Firebase project or production service is connected. Implement/test with emulators only; stop before connecting any real Firebase project/provider or enabling Google Books quota/billing.

## Completed step: Phase 1, Step 1.1

- Scaffolded Vite 8 + React 19 + TypeScript 7 under `app/`.
- Added npm scripts for lint, typecheck, unit tests, and production build; added Vitest.
- `npm ci`: PASS (49 packages installed; audit reported 0 vulnerabilities).
- `npm run lint`: PASS.
- `npm run typecheck`: PASS.
- `npm test`: PASS; runner starts and reports no test files yet (`--passWithNoTests`).
- `npm run build`: PASS.
- Self-review: new files are contained under `app/`; existing PRD, instructions, progress note, and audio were not overwritten. Firebase/secrets are not configured.
- Gate: PASS. Step 1.2 was permitted and is now complete.

## Completed step: Phase 1, Step 1.2

- Replaced the Vite starter screen with an accessible responsive app shell, club selector, synthetic second club, dashboard, and route placeholders for events, members, books, recommendations, settings, create-club, and invitation join.
- Clearly labeled all data and create/join behavior as local preview only; nothing persists and no real member information is used.
- Added route/create-preview, keyboard focus, and axe accessibility tests.
- `npm ci`: PASS (160 packages installed; audit reported 0 vulnerabilities).
- `npm run lint`: PASS.
- `npm run typecheck`: PASS.
- `npm test`: PASS (5 tests).
- `npm run build`: PASS.
- Production preview smoke response: HTTP 200. Desktop (1440×1100) and mobile (390×844) screenshots reviewed; mobile document width is 390px and content wraps without horizontal page overflow.
- Self-review: app is still preview-only and does not imply Firebase auth or persistence. Removed unused Vite starter graphics and replaced starter README/favicon/title. No external font request is made.
- Gate: PASS. Phase 1 exit gate is PASS; Phase 2, Step 2.1 was next and is complete.

## Completed step: Phase 2, Step 2.1

- Added Firebase Web SDK client factory, strict dev/demo-project/emulator configuration guards, dummy `.env.example`, and ignored local environment files.
- Added Firebase config targeting only demo project `demo-book-club-local`, fail-closed Firestore rules, Auth/Firestore/Functions emulator ports, Hosting SPA rewrite config, and a pinned development-only Firebase CLI command invoked through `npx` (not added to the application dependency tree).
- Added a minimal authenticated callable emulator probe and Functions package targeting Node 22. The local emulator used host Node 24 because Node 22 is not installed; this warning is recorded, but the probe built and ran successfully.
- Added one-shot emulator smoke check. `npm run firebase:emulators:check`: PASS — Auth emulator created a synthetic account; Firestore emulator returned the expected permission denial under fail-closed rules; Functions emulator rejected an unauthenticated callable. `emulators:exec` shut all emulators down after the check.
- Firebase Web SDK initially brought in a vulnerable transitive `@grpc/grpc-js`; pinned it to patched `1.14.7` via npm overrides. Root and Functions dependency audits both report 0 vulnerabilities.
- Root `npm ci`: PASS (290 packages; audit 0 vulnerabilities). Functions `npm ci`: PASS (207 packages; audit 0 vulnerabilities; Node engine mismatch warning because local Node is 24 while deployment runtime is 22).
- `npm run lint`: PASS; `npm run typecheck`: PASS; `npm test`: PASS (9 tests); `npm run build`: PASS; Functions TypeScript build: PASS.
- Self-review: `.firebaserc` names only the demo project; rules deny all by default; no production project IDs, credentials, or billing settings exist. The app preview still uses synthetic content and does not initialize Firebase services.
- Gate: PASS. Step 2.2 is now complete.

## Completed step: Phase 2, Step 2.2

- Replaced the deny-all placeholder with deny-by-default tenant-aware Firestore rules. Club membership docs under each club are the authorization source of truth; user membership indexes do not grant access.
- Added role/field validation for account profiles, member profiles, events, reusable book metadata, official reading history, and recommendations. Direct client writes for club creation, membership roles/indexes, invitations, and account deletion are denied for trusted functions.
- Cross-club reads/writes are isolated; inactive/removed profiles are not directory-readable; unused private-profile storage remains closed. RSVP rules remain disabled.
- Added rule tests for anonymous/non-member denial, active membership, multi-club role contexts, stale index non-authorization, removed members, account profile privacy, self-only profile editing/anti-escalation, admin-only event/history writes, member book/recommendation writes, admin status changes, invitation/member-index write denial, and private-path denial.
- `npm run firebase:rules:test`: PASS (10 emulator tests).
- Final standard checks: lint PASS; typecheck PASS; app tests PASS (9); production build PASS; Functions TypeScript build PASS; root and Functions audits PASS (0 vulnerabilities each).
- Self-review: no public exact-location data is allowed; no production rules/project has been deployed. Git diff remains unavailable because Git is not installed/repository absent.
- Gate: PASS. Step 2.3 was next and is now complete.

## Completed step: Phase 2, Step 2.3

- Implemented Google sign-in with Firebase Auth, dev-only emulator enforcement, sign-out, signed-out/loading/error states, and a clearly separate synthetic preview mode when no emulator config is present.
- Implemented atomic authenticated `createClub` callable with rate limiting, owner membership, club-scoped member profile, and account club-switcher index. Added invitation create/redeem/revoke callables with role checks, hashed tokens, one-use default, seven-day expiry, replay protection, and transaction-safe usage counts.
- Raw invitation tokens are placed in URL fragments (not query strings), are returned only at creation, and are not stored/logged in raw form.
- Added authenticated club switcher/onboarding, create-club and join-invitation forms, invitation management for owner/admin, and member-only settings state. Remaining club content pages show empty authenticated views rather than leaking preview/sample data.
- `npm run firebase:emulators:check`: PASS — authenticated/unauthenticated callable behavior, two-club account creation, owner invitation creation, member role denial, invite redemption/replay/revocation, and concurrent one-use redemption.
- Browser integration smoke against local emulators: PASS — Google Auth Emulator account creation/sign-in, self-service club creation, invitation creation/revocation, second synthetic reader invite acceptance, and member/admin invitation-control separation.
- `npm run firebase:rules:test`: PASS (10 tests); root app tests PASS (13); lint/typecheck/build PASS; Functions TypeScript build PASS; root and Functions `npm audit` report 0 vulnerabilities.
- Human gate intentionally not crossed: no real Firebase project selected, no live Google provider configured, no billing enabled, and no production deployment attempted. Local Functions emulator runs on host Node 24 while deployment runtime is set to Node 22.
- Phase 2 SECURITY GATE: PASS for emulator implementation. Real-project/provider configuration remains a later human-approval gate.

## Completed step: Phase 3, Step 3.1

- Added an active-member directory scoped to the selected club, with local search across names/profile interests and explicit “shared with this club” context.
- Added member-owned profile editing for display name, favorite authors/books, genres, hobbies, about, and optional broad city/meetup area. Fields are optional except display name; UI explicitly warns against home addresses/precise location.
- Lists are normalized and bounded; profile writes contain only the member-editable allowlisted fields and a server timestamp. Club roles/status/joinedAt remain server-managed.
- Added unit tests for list normalization/limits and emulator rules tests for self-only update, role-promotion rejection, active-member read rules, and removed-member exclusion.
- Browser/Auth emulator integration check: saved a synthetic profile and verified the updated values appeared in the active member directory.
- Final checks: clean install; lint PASS; typecheck PASS; app tests PASS (16); production build PASS (Firebase auth bundle remains >500 kB uncompressed, about 180 kB gzip); root/Functions audits 0 vulnerabilities; Firestore rules tests PASS (10).
- Self-review: no precise location/address fields; no real member content; member profile reads/updates are club-scoped and role protected.
- Gate: PASS. Step 3.2 was next and is now complete.

## Completed step: Phase 3, Step 3.2

- Added server-controlled member removal and self-leave. The active membership/profile and club-switcher index are removed; authored book/event/history/recommendation attribution and invitations are anonymized/revoked.
- Added owner transfer (old owner becomes admin), prevention of ownerless active clubs, last-owner archival, owner-confirmed permanent archived-club deletion, and account-wide deletion with recent-auth and ownership safeguards.
- Added account settings UI for archived clubs/account deletion and club settings UI for active member management, owner transfer, member removal, and leaving. Account deletion requires typing `DELETE`; archived-club deletion requires typing the exact club name.
- Emulator smoke check passed member removal/anonymization, owner transfer, owner-last-member archive, wrong-name deletion rejection, explicit archive deletion, auto-archive during account deletion, and final account deletion.
- Browser/Auth emulator lifecycle check passed the archive → explicit club deletion → account deletion flow.
- Final checks: `npm ci` PASS (0 audit findings); lint PASS; typecheck PASS; app tests PASS (16); build PASS; Functions build PASS; root/Functions audits 0 vulnerabilities; Firestore rules tests PASS (11).
- Self-review: no live project, billing, or Google OAuth console setup used. A >500 kB minified Firebase/auth lazy chunk warning remains (about 182 kB gzip); it does not fail the build.
- Gate: PASS. Phase 3 is complete; Phase 4, Step 4.1 is now next.

## Completed step: Phase 4, Steps 4.1 and 4.2

- Added club-scoped event create/edit/cancel/restore/delete for owners/admins. Members can view upcoming and past event lists, open event detail, and see location details only while they are active members.
- Event fields: title, start, optional end, event timezone, venue name, optional venue address/meetup details, optional online-meeting details, notes, host/creator, and scheduled/cancelled status. RSVP remains deferred by the approved MVP scope.
- Canonical timestamps are stored as Firestore timestamps; the editor parses wall-clock input in a selected timezone and displays event dates in the event timezone. Helpers reject invalid dates and nonexistent spring-forward local times.
- Destructive deletion requires confirmation; cancellation is reversible and visually distinguished from deletion. The home dashboard shows the next scheduled gathering and links to its detail page.
- Firestore rules allow event reads only for active club members and writes only for owner/admin roles; clients cannot forge creators, timestamps, or invalid time ranges.
- Unit tests cover timezone conversion, DST boundaries, round-tripping for edits, and invalid input. Rules tests cover admin create/edit/cancel/delete, member read/write denial, cross-club denial, and invalid time ranges. The browser event check passed create/edit/cancel/restore/delete, address removal, and the dashboard next-event link against local emulators.
- Final checks: lint PASS; typecheck PASS; app tests PASS (21); production build PASS (Firebase/auth chunk remains >500 kB uncompressed, about 187 kB gzip); Firestore rules tests PASS (11); emulator smoke checks PASS; event UI emulator check PASS.
- Self-review: no live project, billing, or Google OAuth console setup used. Event location is not written to analytics or logs. Preview-mode shell tests were updated to render the exported preview shell directly because emulator configuration now selects the authenticated workspace.
- Gate: PASS. Phase 4 exit gate is complete; Phase 5, Step 5.1 is next.

## Completed step: Phase 5, Step 5.1

- Added `app/src/lib/books.ts` with club book metadata, provider/ISBN validation, edition-aware identity keys, exact catalog reuse, possible-duplicate detection for review, catalog search, reading-month helpers, and a create payload that omits empty/undefined fields because Firestore rejects `undefined`.
- Added `/books` with the club’s reading history and reusable book catalog, `/reading-history/new` and `/reading-history/:entryId/edit` for owner/admin records, `/recommendations` for member suggestions with status filtering, and `/recommendations/new` plus `/recommendations/:recommendationId/edit`. `/books/:bookId/edit` corrects catalog metadata (admin or the member who added it).
- Both reading-history and recommendation forms search the saved club catalog first, allow manual entry when a book is missing, reuse exact ISBN/provider matches instead of duplicating metadata, and require explicit confirmation before saving a same-title/first-author possible duplicate.
- Reading-history records reference a catalog `bookId` and keep only reading date, optional discussion event, club rating, and notes. Recommendations reference the same catalog IDs, support suggested/shortlisted/chosen/read/passed statuses for owners/admins, and let members edit or delete their own suggestions.
- Firestore rules already allowed active-member reads, member book/recommendation creation, author book correction, admin book corrections, admin-only reading history, and admin status changes. Added/expanded rules tests for member book correction versus cross-club denial, author note edits versus member status changes, admin status changes, and admin-only reading-history writes.
- Browser emulator check passed manual catalog entry, reading-history display, catalog reuse in recommendation creation, status change, author note editing, metadata correction, and the corrected title appearing on both pages.
- Final checks: lint PASS; typecheck PASS; app tests PASS (34); production build PASS (Firebase/auth chunk >500 kB uncompressed, about 195 kB gzip); Firestore rules tests PASS (12); emulator smoke checks PASS; books UI emulator check PASS.
- Self-review: book metadata stays club-scoped; external lookup is not connected and no provider key, quota, billing, or real project is used. Manual entry works with no network. Preview mode is unchanged.
- Gate: PASS. Step 5.2 may begin with a fixture-backed adapter; live Google Books calls still require owner approval.

## Completed step: Phase 5, Step 5.2

- Added `app/src/lib/bookLookup.ts`, a Google Books adapter that maps provider volumes into the existing manual-entry form values (title, authors, ISBN-10/13, publisher, date, description, pages, categories, language, cover, and provider edition ID). Covers are upgraded to HTTPS and all fields are bounded by `BOOK_LIMITS`.
- Lookup is opt-in: without `VITE_GOOGLE_BOOKS_API_KEY` the adapter is disabled and makes no network request. Manual entry and the club catalog remain fully usable offline.
- Integrated the adapter into the existing catalog-first book picker: members can still search saved club books first, then optionally look up online, import a result into the form, review it, and save it to the club catalog. Provider errors and empty results show a manual-entry fallback message.
- Added `app/src/lib/bookLookup.fixtures/google-volumes.json` and `app/src/lib/bookLookup.test.ts` covering disabled/no-key behavior, short-query suppression, field mapping, invalid-volume filtering, and error propagation. No live provider key, quota, billing, or real project is used.
- Added `app/DEPLOYMENT.md`, `app/.env.production.example`, and guarded `app/scripts/deploy.mjs` plus `deploy:hosting`, `deploy:firestore`, `deploy:functions`, and `deploy:all` npm scripts. The wrapper requires `FIREBASE_PROJECT_ID` and refuses empty/demo project IDs; it does not perform any deploy by itself.
- Reduced the production build's Firebase/auth chunk warning by code-splitting Firebase per product (app, auth, Firestore, Functions, support) and lazy-loading the event/book workspaces. The largest emitted chunk is now the Firestore vendor chunk at ~464 kB minified (no >500 kB warning).
- Final checks: lint PASS; typecheck PASS; app tests PASS (38); production build PASS with no large-chunk warning; Firestore rules tests PASS (12); emulator smoke checks PASS; books UI emulator check PASS.
- Self-review: external lookup stays disabled by default and behind explicit config; synthetic fixtures only; no real Firebase project/provider/billing/deploy connected.
- Gate: PASS for emulator/fixture scope.

## Next permitted action

Owner review of `app/DEPLOYMENT.md` and explicit approval to (1) select/create a real Firebase project, (2) configure live Google OAuth and authorized domains, (3) approve any Google Books key/quota/terms and billing, and (4) run the guarded rules/functions/hosting deploy scripts. Until then, continue with emulator/fixture-only work.
