# Book Club Companion — Start-to-Finish Build Instructions

**Purpose:** This is the execution playbook for implementing the product in `BOOK_CLUB_APP_PRD.md`. Follow it sequentially. Do not skip a gate, begin the next phase, or deploy because an earlier step “probably works.”  
**Product scope:** Multi-club platform; Google-authenticated users can create private clubs, invite people to those clubs, and belong to multiple clubs; React + TypeScript; Firebase Hosting, Firebase Authentication with Google, Cloud Firestore, and trusted Cloud Functions only where justified.  
**Current status:** Planning only. No application implementation has started. This document is not authorization to begin implementation.  
**Working product name:** Book Club Companion (placeholder; do not treat as a final brand decision).

## 0. Non-negotiable execution contract

These instructions apply to every agent or person building the app.

1. **Work one numbered step at a time.** Finish its checklist, run its checks, record the result, and pass its gate before starting another step.
2. **Work one phase at a time.** A phase is complete only when its exit gate passes. Do not begin the next phase while a required check is failing, unrun, or unexplained.
3. **Ask rather than guess** when a decision affects privacy, access, money, data deletion, real member data, production configuration, or an irreversible action.
4. **Use the PRD as product scope.** This file controls execution order and quality gates. If these documents conflict, stop and ask the product owner; do not silently choose.
5. **Do not weaken a test, security rule, type, lint rule, or acceptance criterion to make a gate pass.** Fix the underlying issue or report the blocker.
6. **Do not expose secrets.** Never request or put passwords, OAuth client secrets, service-account JSON, private keys, or production tokens in chat, source control, logs, screenshots, or committed `.env` files. Have the owner configure credentials locally or in the provider’s secret manager.
7. **Never use real member data in development or tests.** Use synthetic fixtures until the owner explicitly approves an import and its fields.
8. **Do not deploy to production, change billing, create paid resources, or invite real users without explicit human approval for that exact action.** A request to build the app is not approval to publish it.
9. **Preserve existing user work.** Inspect the repository and working tree before edits. Do not discard or overwrite unrecognized files or changes.
10. **Maintain a progress ledger.** At the start of implementation, create `IMPLEMENTATION_PROGRESS.md` with current phase/step, decisions, changed files, commands/checks and results, blockers, and next permitted action. Update it after every step and at every gate.
11. **Require an explicit start instruction.** Approval of product defaults, creation/revision of this document, or answers to planning questions do not authorize application implementation. Start coding only after the owner explicitly asks to begin building. If the owner says to pause or not build, stop implementation immediately; continue documentation-only work only when specifically requested.

## 1. How to run a step

For each step:

### 1.1 Inspect

- Read this file and `BOOK_CLUB_APP_PRD.md` before work.
- Inspect the actual repository state, relevant files, package scripts, and uncommitted changes.
- Read any local `AGENTS.md` or equivalent instructions that apply.
- Identify the specific requirements and acceptance criteria the step implements.

### 1.2 Plan narrowly

- State the step’s intended outcome and files likely to change.
- Identify privacy/security implications, dependencies, and the exact checks to run.
- If required information is missing and no documented safe default exists, ask the owner and stop this step.
- Do not broaden scope as a substitute for resolving ambiguity.

### 1.3 Implement the smallest complete change

- Keep the change consistent with the existing stack and patterns.
- Add/update tests with the feature; do not postpone them to a later phase.
- Avoid adding libraries unless their purpose, maintenance status, and cost/security implications are understood.
- Keep product UI responsive, accessible, and explicit about empty/loading/error states.

### 1.4 Verify and self-review

- Run each check required by the step. Record the exact command and pass/fail result.
- Inspect the diff, not just the test output. Check for unrelated changes, accidental secrets, unsafe defaults, TODOs, and missing tests.
- Compare implementation to the relevant PRD criteria and this step’s checklist.
- If a check fails, use the Ralph loop below. A command that could not run is **not** a pass.

### 1.5 Gate

- Mark the step `PASS`, `BLOCKED`, or `NEEDS HUMAN INPUT` in the progress ledger.
- Continue only if every required gate item is `PASS`.
- For `BLOCKED` or `NEEDS HUMAN INPUT`, report what was attempted, evidence, impact, and the smallest clear question/action needed. Stop dependent work until resolved.

## 2. Ralph loop (bounded implementation-and-check loop)

Use this loop for a failing test/check or a concrete self-review defect. It is not permission to repeat broad edits or lower quality bars.

1. **Capture the failure:** exact command, failing assertion/output, expected behavior, and likely affected requirement.
2. **Diagnose before editing:** inspect the relevant code/test/config and identify a root-cause hypothesis. If there are multiple materially different hypotheses, test the safest one or ask for input.
3. **Make one minimal corrective change.** Do not bundle unrelated refactors.
4. **Run the narrowest relevant check.** If it passes, run the step’s full required check set and relevant regression tests.
5. **Self-review the diff:** confirm the test still tests the intended behavior, the fix has not weakened security/accessibility, and no unrelated files changed.
6. **Repeat only if needed, up to five iterations per distinct failure.** Record each iteration and result in the ledger.
7. **After five unsuccessful iterations, stop.** Summarize evidence, remaining risk, and a focused request for human direction. Do not skip the gate or move to the next phase.

If the failure is caused by unavailable credentials, external service access, a paid Firebase capability, or an unmade product decision, do not consume loop iterations trying to bypass it. Mark it `NEEDS HUMAN INPUT` immediately.

## 3. Human-input policy and proposed defaults

Ask only the decisions needed for the current step. Do not ask for secrets. The owner can approve the proposed defaults explicitly or provide alternatives. If an answer changes architecture or privacy, update the PRD/decision record before implementation continues.

### Proposed defaults (not automatic consent)

- Multi-club platform from the first release; signed-in users can create clubs and belong to multiple clubs.
- A user can join an existing club only by invitation; no public club/member discovery.
- Club creator becomes owner only through trusted atomic server-side creation; no client-assigned owner roles.
- Club creator enters the club’s name during setup. The app operator does not need Becca’s club name or member list to build/test.
- Use synthetic club/member/book data in development and test environments. Never seed the actual book club’s personal data without explicit approval.
- Member location is optional and limited to a broad city/area or preferred meetup area; no home address or live location.
- Only admins manage events and official reading-history records; all members can submit recommendations and edit their own profiles.
- Defer RSVP for the first MVP; add it later only if the club confirms it is useful. If included, decide explicitly who can see responses.
- Recommendation statuses, no voting in MVP.
- No Secret Santa matching, gift exchange assignments, or shipping addresses in MVP.
- If a member leaves a club, remove their club profile/membership and access, but retain shared club records with attribution anonymized as “Former member.” Account deletion removes the account and memberships across all clubs and anonymizes retained contributions.
- An owner must transfer ownership before leaving while other active members remain. If the owner is the last member, archive the club; permanent deletion is a separate explicit owner action.
- Google Books lookup plus manual entry; use a properly restricted API key if needed, and get approval before enabling paid quota/billing.
- A development/staging Firebase project first; production deployment always requires a separate explicit approval.
- “Book Club Companion” remains a placeholder; use neutral styling until branding is supplied.

### Inputs to obtain before relevant gates

| Input | Needed by | Why it matters | Safe handling |
|---|---|---|---|
| Confirm/modify the proposed MVP defaults above, especially location meaning, permissions, RSVP, and voting | Phase 0 gate | Establishes product behavior and privacy expectations | Multi-club direction is confirmed; remaining privacy decisions still require confirmation |
| App/product brand name (optional; may remain a placeholder during implementation) | Before public launch/branding | Separate from user-created club names | Use a neutral temporary label until selected; check name/domain availability before launch |
| Initial owner/admin email | Only if the owner wants a pre-provisioned production/staging admin; not needed for emulator tests or customer self-service club creation | Supports controlled test/admin setup if required | Use email identifiers only; do not send credentials |
| Firebase project ownership and whether an existing project should be used or a new development project created | Firebase integration gate | Prevents using the wrong account/project or creating chargeable resources | Owner creates/selects project in Firebase Console; do not send private keys |
| Approval for enabling Google sign-in, Firestore, Hosting, Functions/App Check, and any billing-required features | Before enabling each service | Some capabilities can incur charges or require billing | Owner performs/approves console actions; start with Emulator Suite |
| Book-club visual/brand preferences (optional) | UI polish only | Avoids invented brand decisions | If absent, use a simple neutral accessible design |
| Whether existing member/book/event records should be imported and which fields are approved | Before any import | Member data requires consent, minimization, and validation | Owner supplies a reviewed export through an approved local/private path; never paste sensitive records into chat |
| Production domain, privacy notice/retention decisions, and explicit launch approval | Production gate | Required before inviting real users or publishing | Owner controls DNS, legal/policy text, and deploy approval |

## 4. Phase 0 — Product decisions and implementation readiness

**Goal:** Convert the PRD’s open questions into recorded product decisions and confirm the repository/environment can support work.

### Step 0.1 — Repository and instruction discovery

- List all project files and inspect git/repository status if available.
- Read applicable contributor instructions and the PRD.
- Identify whether this is an empty project or an existing application; do not replace existing work.
- Create `IMPLEMENTATION_PROGRESS.md` only after confirming the name does not collide with user work.

**Check:** Repository context and existing files are documented; no user changes are at risk.

### Step 0.2 — Resolve MVP choices

- Present the proposed defaults in Section 3 and obtain owner confirmation for any privacy/access decision not already explicitly approved.
- Specifically resolve any remaining choices not covered by the approved defaults: location granularity, who can create events/official reads, RSVP visibility, recommendation statuses/voting, and whether gift-exchange functionality is out of MVP. Multi-club membership, member deletion/attribution, and owner transfer/last-owner behavior have been decided as recorded in Section 3.
- Record decisions, date, and unresolved items in `IMPLEMENTATION_PROGRESS.md` or a dedicated decision log.

**Check:** Every MVP P0 requirement has an implementable interpretation. No exact-location or private-data behavior is inferred.

### Phase 0 exit gate — STOP until passed

- [ ] Repository and applicable instructions inspected.
- [ ] Product defaults accepted or replaced by explicit decisions.
- [ ] Multi-club lifecycle is defined: self-service create, invite-only join, per-club role/profile, club switcher, and owner-transfer/leave safeguards.
- [ ] No unresolved privacy, membership, data-ownership, or MVP-scope ambiguity remains.
- [ ] Progress ledger exists and identifies the next allowed step.

If the owner is unavailable, finish documentation-only preparation that does not depend on these choices, then stop. Do not implement ambiguous permissions or profile visibility. Passing Phase 0 is necessary but not sufficient to begin coding; the explicit start instruction in Section 0 is also required.

## 5. Phase 1 — Project foundation and design system

**Goal:** Establish the app skeleton and repeatable local checks without connecting real production services.

### Step 1.1 — Select/confirm repository stack

- If no application exists, use React + TypeScript + Vite unless an existing instruction or user choice says otherwise.
- Confirm package manager and supported Node version; pin runtime/package-manager expectations.
- Add only foundational dependencies needed for routing, forms, validation, and testing. Document why each nontrivial dependency is needed.
- Add scripts for development, build, lint, typecheck, unit tests, and formatting as appropriate.

**Checks:** clean install; lint; typecheck; unit-test runner starts; production build succeeds.

### Step 1.2 — App shell and UX foundation

- Implement responsive layout, primary navigation, protected-route shell, loading/error/not-found states, and placeholder route pages.
- Include an authenticated club-selection state with “Create a club,” “Join with invitation,” and club switching. Keep club-specific navigation/data scoped to the selected club.
- Use semantic HTML, keyboard-accessible controls, visible focus, and accessible labels.
- Establish shared form controls, confirmation pattern, and toast/inline error pattern only where useful.
- Do not add fabricated club data as if it were real; clearly label fixtures/demo mode.

**Checks:** route smoke tests; keyboard navigation; responsive manual check at narrow and wide viewport sizes; accessibility automated scan if configured.

### Phase 1 exit gate

- [ ] Local install/build/lint/typecheck/test commands are documented and pass.
- [ ] App shell works on mobile and desktop; no core route is unreachable.
- [ ] No real Firebase credentials or secrets are required to run the shell.
- [ ] Self-review finds no unrelated or accidental changes.

## 6. Phase 2 — Firebase foundation, auth, membership, and authorization

**Goal:** Establish secure identity and club boundaries before building data-bearing screens.

### Step 2.1 — Emulator-first Firebase setup

- Configure Firebase client SDK and Firebase Emulator Suite for Auth, Firestore, and Functions if used.
- Add environment-variable validation and a safe local example file with placeholders only.
- Ensure development builds cannot silently point to production.
- Document emulator start/seed commands.

**Checks:** app starts against emulator; missing config gives a clear error; no secret is tracked; production project ID is not accidentally selected.

### Step 2.2 — Data model and security rules

- Implement account-level user/membership index and the approved `clubs/{clubId}` tenant structure from the PRD; write Firestore rules deny-by-default.
- Enforce authenticated active club membership for all club reads.
- Treat membership under the club as authorization source of truth. Any account-level club-switcher index is denormalized and must not independently grant access.
- Ensure every query/document operation is scoped to a selected club and validated membership; never trust a client-provided club ID by itself.
- Enforce role checks on administrative writes and ownership checks on profile/RSVP/recommendation writes.
- Validate allowed fields/types/enums and prevent users changing role, status, creator, or audit fields.
- Keep any genuinely private fields outside member-readable documents.
- Add explicit rules tests for anonymous, authenticated non-member, member, admin, owner, removed member, and cross-club attempts.

**Checks:** Firebase Emulator Suite rules tests pass, including every negative case; review each collection and subcollection against a read/write matrix. No “temporary open” rules allowed, even locally if they could be deployed accidentally.

### Step 2.3 — Google sign-in, club creation, invitations, and switching

- Implement Google sign-in/out and auth-state handling.
- Implement clear states for signed out, authenticated with no clubs, club creator, invited, active member, disabled/removed member, and expired/revoked invitation.
- Allow an authenticated user to create a private club, enter its name/timezone, and become that club’s owner through a trusted atomic operation that writes the club, owner membership, and user membership index together.
- Allow the same user to create/join more than one club and switch between club contexts. Roles and profile details are independent in each club.
- Add abuse protection/rate limits to club creation; do not add billing or arbitrary product limits without approval.
- Seed local/emulator tests with at least two synthetic clubs and several synthetic accounts, including one account in both clubs with different roles.
- Invitation redemption must be non-guessable, validated server-side or transactionally, replay-safe, revocable, and role-safe. Never trust a client-supplied role.
- Store only a hash of the invitation token. Put the one-time raw token in the URL fragment, not the query string, and keep it out of logs/referrers.
- Add safeguards for owner leaving/deleting a club: no orphaned active club; require transfer or owner-approved archive/closure policy.
- Add tests for club creation, invitation limits, expiry, revocation, replay, wrong club, concurrent redemption, multiple membership, switching, and complete cross-club access denial.

**Human gate:** Before connecting to an actual Firebase project or enabling Google provider, obtain the project owner’s confirmation. The owner enters/configures console values and authorized domains. Never ask for their account password or service-account key.

**Checks:** Emulator auth/onboarding flows pass; all non-member data requests fail; admin bootstrap cannot be claimed by another account.

### Phase 2 exit gate — SECURITY GATE

- [ ] Rules tests pass for all roles and negative cases.
- [ ] No unauthenticated or non-member data access exists.
- [ ] Cross-club read/write isolation passes using at least two synthetic clubs.
- [ ] Club creation atomically initializes the owner membership and does not permit client self-promotion.
- [ ] Multi-club switching/indexing does not become an authorization bypass.
- [ ] Admin privileges cannot be self-assigned.
- [ ] Invitation lifecycle is tested and replay-safe.
- [ ] Emulator/local vs production config is unmistakable.
- [ ] A second self-review of rules and data boundaries is complete.

Do not proceed to member/event/book screens until this gate passes. If rules correctness is uncertain, stop for review rather than treating UI hiding as security.

## 7. Phase 3 — Member directory and privacy-safe profiles

**Goal:** Deliver useful, member-owned profiles with the approved visibility model.

### Step 3.1 — Profile data and edit flow

- Implement only approved fields: display name, optional avatar, favorites, genres, hobbies/interests, short about text, and approved broad location label.
- Optional fields must be skippable and have sensible length/count limits.
- Clearly label who can see each field before save; avoid generic “private” switches unless data is physically stored and protected separately.
- Do not add address, precise coordinates, phone, birthday, or exchange-specific secrets.
- Allow a member to view/edit their own profile and see club-visible details of others.

**Checks:** profile validation tests, rules tests for self-vs-other edits, blank/long/unicode input tests, keyboard and screen-reader smoke test.

### Step 3.2 — Directory and removal/deletion behavior

- Add member directory and member detail page, including understandable empty states.
- Implement admin removal/disable behavior; revoked membership immediately loses data access.
- On leaving a club, remove the member from its active directory and revoke access; anonymize retained club contribution attribution as “Former member.” Do not delete account-level identity if the person still belongs to other clubs.
- For account deletion, remove the account-level profile and memberships across all clubs and anonymize retained contributions. Implement a clear request/confirmation flow; do not promise deletion is complete until all scoped records and Firebase Auth identity handling are addressed.
- Require an owner transfer before an owner leaves a club with other active members. If the owner is the last member, support archive; permanent deletion is a distinct, clearly warned, explicit owner action.

**Checks:** removed member cannot read that club; member remaining in another club retains only that other membership; retained records display “Former member”; account deletion covers all memberships; owners cannot orphan clubs; archive and permanent deletion are distinct and authorized.

### Phase 3 exit gate

- [ ] Profile fields/visibility match approved product decisions.
- [ ] No precise/private location is collected by default.
- [ ] Every profile edit/delete permission has a positive and negative test.
- [ ] Accessibility and responsive checks pass.

## 8. Phase 4 — Events and locations

**Goal:** Allow authorized organizers to maintain event details and members to find them.

### Step 4.1 — Event lifecycle

- Implement create/edit/cancel/delete according to approved permissions.
- Validate title, start/end, timezone, venue, optional address/online details, host, notes, and status.
- Store canonical timestamps and display in the event/member timezone rules agreed in the PRD.
- Confirm destructive actions and distinguish cancelled events from deleted events if that is the approved policy.
- Keep event location visible only to active club members; do not place it in public metadata, analytics, or logs.

**Checks:** event validation and role tests; timezone boundary/DST tests; unauthorized read/write tests; date sorting and cancelled-event tests.

### Step 4.2 — Event list/detail and RSVP (if approved)

- Implement upcoming and past lists, event detail, empty/error/loading states.
- If RSVP is approved, implement Going/Maybe/Can’t make it and ensure users can change only their own RSVP.
- Implement RSVP visibility exactly as approved; do not assume all attendees may see it.
- Calendar export is optional P1; only implement if within agreed MVP scope.

**Checks:** member and admin workflows; mobile layout; RSVP authorization tests; event address never appears in analytics/logging.

### Phase 4 exit gate

- [ ] Only authorized roles can manage events.
- [ ] Every active club member can find approved event information.
- [ ] Location is not publicly readable and privacy behavior is tested.
- [ ] Timezone, RSVP, and cancellation behavior match recorded choices.

## 9. Phase 5 — Book catalog lookup, reading history, and recommendations

**Goal:** Make shared book records searchable and easy to add, without depending on an external catalog.

### Step 5.1 — Book domain model and manual entry

- Separate reusable book metadata from club-specific reading-history entries and recommendations.
- Define required/optional fields and constraints; allow multiple authors and distinguish works/editions without assuming one catalog result is canonical.
- Make the selected club’s saved catalog the first search source. A selected existing book must be reusable from both reading-history and recommendation forms.
- Reuse an existing book by stable provider ID and/or ISBN when possible. Do not merge records solely because titles look similar; surface possible duplicates for review.
- Store selected bibliographic metadata separately from club-specific read dates, notes, recommendation status, and member attribution.
- Implement manual entry/edit as a first-class path.
- Prevent accidental duplicate submissions and support retry-safe writes where applicable.

**Checks:** model/validation tests; duplicate submission/reuse tests; two editions of a title remain distinguishable; manual entry works with no network/provider configured; the same saved book can be selected from read-history and recommendation forms.

### Step 5.2 — External lookup adapter

- Implement a catalog-provider adapter with Google Books as the initial provider, based on the verified official API docs in the PRD. Do not build a custom global book database.
- Query the selected club’s saved catalog first. On a miss, type-ahead external search starts only after a useful minimum query and a 300–500 ms debounce; cap results and ignore/cancel stale requests.
- Show title, author(s), date/year, edition/ISBN, and cover thumbnail only when the provider supplies those fields. Selecting a result prefills an editable form; the user confirms the correct book/edition before it is saved.
- Do not persist every search. Persist selected bibliographic metadata once in the current club catalog; reading-history and recommendation records reference that saved book ID.
- Normalize provider metadata and identifiers into the app’s model, preserve provider/source IDs when allowed, and gracefully tolerate absent or malformed fields.
- Google Books public-data requests require an API key or OAuth token. Treat an API key as a restricted project identifier, not as a user credential: if used in the browser, restrict it to the Books API and authorized HTTP referrers; alternatively proxy the call through a trusted function for control/caching. Never expose service-account credentials or OAuth client secrets. Confirm current quota and terms.
- Do not add Open Library as an automatic second request for every keystroke. Its published usage guidance requests low-volume human-facing access, caching, and an identifying User-Agent/contact; reassess its terms/availability before adding it as a fallback.
- Respect provider attribution, cover-image display/use guidance, metadata retention terms, and API usage limits. Send only book title/author/ISBN to a provider—never club names, member profiles, recommendations, or private notes.
- Build resilient no-result, timeout, quota, malformed-response, and provider-unavailable states.

**Human gate:** Ask before enabling billing or paid quota, creating a billable proxy/function if not already approved, or accepting any provider terms that require owner action. If credentials/configuration are not yet approved, test with provider fixtures/mock and manual entry, mark live lookup integration blocked, and stop only that dependent step. Do not block independent offline functionality.

**Checks:** adapter unit tests with fixtures; query debounce and stale-result tests; local-first catalog and record-reuse tests; selected external result is saved once and re-used; manual fallback verified; provider failures do not break the form; verify no private club/member data is sent to the provider.

### Step 5.3 — Reading history

- Implement admin-managed add/edit/remove entries and searchable list/detail.
- Search by title/author and filters supported by the approved scope (year/genre where metadata exists).
- Keep club discussion notes distinct from provider metadata; constrain and escape displayed user content.
- Verify Firestore query indexes are checked in/documented when required.

**Checks:** role tests; search/filter tests; pagination tests if applicable; no-results state; metadata correction test.

### Step 5.4 — Recommendations

- Implement member-submitted recommendation with optional reason and initial Suggested status.
- Allow status transitions only to approved roles and approved values; preserve attribution/update audit fields.
- Implement browsing/search and status filters. Do not add votes without explicit scope approval.

**Checks:** recommendation owner/admin authorization tests, allowed-transition validation, attribution behavior, empty state and search tests.

### Phase 5 exit gate

- [ ] Manual book entry works independently of Google Books.
- [ ] Search checks the selected club’s catalog first, then provides debounced external lookup; selected metadata is reviewed before persistence and reusable afterward.
- [ ] Provider attribution/usage/cover handling and API-key restrictions are documented; no unapproved paid service is enabled.
- [ ] Reading history and recommendations have correct role enforcement.
- [ ] Duplicate/retry behavior has tests.
- [ ] No private catalog credential is exposed to the browser or repository.

## 10. Phase 6 — Product integration, accessibility, and quality

**Goal:** Verify the application as a coherent product rather than a set of individually passing screens.

### Step 6.1 — Dashboard and navigation integration

- Populate Home with the next event and approved book/recommendation summaries.
- Verify navigation, back behavior, deep links, auth redirects, and empty states across all core sections.
- Ensure dashboard summaries do not reveal data to non-members.

### Step 6.2 — Accessibility and responsive review

- Run automated accessibility checks where available, then manually test keyboard-only navigation and focus order.
- Test screen-reader labels for dialogs/forms/status changes if tools are available.
- Check color contrast, text scaling, reduced motion, validation messaging, and touch target sizes.
- Review small mobile viewport, tablet, and desktop; fix overflow and sticky elements obscuring content.

### Step 6.3 — Error and resilience review

- Exercise offline/slow network, expired auth, permission denied, provider timeout, empty dataset, and stale data cases.
- Ensure errors explain a safe next action without revealing internals or sensitive content.
- Confirm retries do not duplicate writes and loading indicators do not become stuck.

### Phase 6 exit gate

- [ ] Core member/admin journeys complete end-to-end in emulator/staging.
- [ ] Accessibility and responsive checks have recorded results.
- [ ] Errors and retries behave safely.
- [ ] No console error, unhandled rejection, or sensitive log remains in normal flows.

## 11. Phase 7 — Release hardening and staging pilot

**Goal:** Validate release configuration and workflows with synthetic or expressly approved data before launch.

### Step 7.1 — Full automated verification

Run and record all available checks, adapting names to repository scripts:

- Clean dependency install and lockfile verification.
- Formatting check.
- Lint.
- Typecheck.
- Unit/component tests.
- Firestore/Functions security rules tests using emulators.
- Integration tests for sign-in/onboarding, profile, event, book, recommendation.
- End-to-end smoke tests against emulator or staging.
- Production build.
- Dependency/security audit appropriate to the project.
- Accessibility automated scan.

No test may be silently skipped. If a check is unavailable, document why, risk, and owner-approved mitigation.

### Step 7.2 — Configuration and security review

- Confirm staging and production Firebase projects are separate.
- Verify rules deployed to staging are the tested version and default access is denied.
- Verify Google authorized domains and redirect handling without exposing OAuth secrets.
- Verify App Check rollout plan and avoid locking out legitimate test clients accidentally.
- Verify no secret, private member data, test token, or production identifier was committed.
- Review Firebase indexes, function IAM, logs, rate limits, data retention, and backup/export plan.
- Check likely Firebase and catalog-provider usage/costs against owner expectations; obtain approval before enabling billing.

### Step 7.3 — Pilot

- Get explicit approval before using any real club account/data.
- Start with a synthetic test club and synthetic test members in emulator/staging; then, only with approval, pilot by asking Becca to create her own club and invite a small group.
- Use synthetic data unless the owner approves a specific import file and its fields.
- Collect feedback directly; do not add analytics tracking of personal content.
- Log issues by severity and fix all critical/high security, privacy, data-loss, or blocking usability issues before release.

### Phase 7 exit gate

- [ ] Full test matrix passes or each exception has an explicit approved mitigation.
- [ ] Staging security rules, Google sign-in, and deployment configuration are reviewed.
- [ ] Cost/billing exposure is understood and approved.
- [ ] Pilot feedback has no unresolved critical/high issue.
- [ ] Data import is absent or explicitly consented and validated.

## 12. Phase 8 — Production launch (human approval required)

**This phase must not run automatically.** Before every production-changing action, state the action, project, expected effect, rollback path, and likely cost, then wait for explicit owner approval.

### Step 8.1 — Launch-readiness summary

Present:

- What is included and explicitly excluded.
- Exact production Firebase project and domain.
- Test results and any remaining known limitations.
- Security/privacy checklist and data import plan.
- Expected services/cost exposure and any billing requirement.
- Rollback procedure and support/contact plan.

Wait for an explicit response authorizing production deployment. Silence or a general “looks good” earlier in the project is not authorization.

### Step 8.2 — Deploy only approved services

- Deploy only the reviewed commit/build and explicitly approved Firebase resources.
- Verify hosting domain, Google login, Firestore rules, and functions in production with a controlled test account.
- Confirm non-member access is denied before inviting any real members.
- Do not import real data or distribute invites until separately approved.

### Step 8.3 — Post-deploy verification and handoff

- Run production smoke checks without exposing real data.
- Confirm monitoring/error reporting is active and free of sensitive payloads.
- Document how to invite/revoke members, administer content, review costs, export/delete data, and roll back.
- Record deployment version/date and the owner’s final acceptance in the progress ledger.

### Phase 8 exit gate

- [ ] Explicit deployment approval recorded.
- [ ] Production smoke tests pass.
- [ ] Owner has admin handoff and rollback instructions.
- [ ] No real-member invitation/import occurred without its own approval.

## 13. Final definition of done

The MVP is done only when all are true:

- [ ] All approved MVP P0 requirements in `BOOK_CLUB_APP_PRD.md` are implemented or explicitly deferred by the owner.
- [ ] Authentication is Google-based and club access is invitation/membership gated.
- [ ] Firestore rules deny by default and pass positive and negative emulator tests.
- [ ] Member profiles and location follow the approved privacy model.
- [ ] Events, read history, and recommendations work end-to-end for correct roles.
- [ ] Book lookup is convenient but manual entry remains fully usable.
- [ ] Responsive/accessibility review and release checks are documented.
- [ ] No unresolved critical/high security, privacy, or data-integrity issue remains.
- [ ] Production is deployed only if separately approved; otherwise handoff is staging-ready.
- [ ] Progress ledger, setup/runbook, known limitations, and owner decisions are current.

## 14. Required completion report

At the end of each phase, report to the owner:

1. Phase and step completed.
2. Files/features changed.
3. Exact checks run and pass/fail results.
4. Gate checklist status.
5. Remaining known risks or limitations.
6. Any human decision needed before the next step.
7. The next permitted action—never imply the next phase has started before its gate passes.

At final completion, include run/deploy instructions, Firebase setup assumptions, test evidence, production status, and any remaining manual tasks. Never claim a check or deployment was completed unless there is evidence in the ledger.
