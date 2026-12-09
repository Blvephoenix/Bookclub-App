# Book Club Companion — Product Requirements & Product Plan

**Status:** Initial product brief, based on the book-club idea in the supplied transcript  
**Audience:** Product, design, and engineering  
**Product type:** Private, responsive web app for a book club  
**Working name:** Book Club Companion (placeholder)

## 1. Executive summary

Book Club Companion is a multi-club platform where a person can create an account, create one or more private book clubs, and invite people to each club. Each club gets a private shared space to keep track of its members, events, books read together, and book recommendations. A user can belong to more than one club and switch between them. It replaces scattered messages, notes, and informal memory with a small, welcoming club hub for each group.

The app should help members answer four questions quickly:

1. **When and where are we meeting?**
2. **Who is in our club, and what do they enjoy?**
3. **What have we read together?**
4. **What should we consider reading next?**

Member profiles are also intended to make thoughtful gestures—such as Secret Santa exchanges—easier. Because profiles may include personal interests and location information, the product must be private by default, transparent about what is shared, and avoid collecting sensitive information the club does not actually need.

## 2. Product vision and principles

### Vision

Make it easier for a book club to stay connected between meetings and preserve the shared history and personality that make the group special.

### Product principles

- **Club-first and invitation-only:** this is a private space for a known group, not a public social network.
- **Useful before clever:** make the basics—events, profiles, read history, and recommendations—fast and dependable.
- **Member-owned profiles:** a member controls their own profile and can choose what personal information to share with the club.
- **Privacy by design:** do not collect exact home addresses, birthdays, or other sensitive details unless there is a clear, consent-based use case.
- **Book lookup is a convenience, not a dependency:** members can always add or correct a book manually.
- **Warm and low-pressure:** the experience should support the club’s relationships, not add chores or engagement pressure.

## 3. Problem statement

Book-club logistics and social details tend to live across group chats, calendars, paper notes, and individual memory. This makes it difficult to find event details, remember what the group has read, discover recommendations, or recall a member’s interests when planning a thoughtful gift. The app brings those related details together in one private, searchable place.

## 4. Goals and non-goals

### Goals

- Give members one reliable place to see upcoming club events and their locations.
- Provide a member directory with useful, voluntarily shared interests and hobbies.
- Maintain a searchable history of books the club has read together.
- Let members contribute book recommendations and see their status.
- Make adding books quick through title/author lookup, while supporting manual entry.
- Support Google sign-in and protect club data from non-members.
- Let a signed-in user create a club without requiring the product operator to know that club’s name or pre-create its owner account.
- Let an account belong to multiple clubs, with club-scoped roles, profiles, events, books, and recommendations.
- Establish a data model that can support optional gift exchanges later without exposing gift preferences to everyone.

### Not goals for the first release

- Public discovery of clubs or public member profiles.
- Direct messaging, social feeds, comments, or follower counts.
- Payments, subscriptions, or commerce.
- Full library lending, inventory, or barcode-scanning workflows.
- A sophisticated book-review platform or algorithmic recommendation engine.
- Automatic Secret Santa matching in the MVP.
- Persistent tracking of a member’s location or collection of exact home addresses.

## 5. Target users and roles

### Primary users

- **Club member:** wants to see events, learn/revisit member interests, browse shared reading history, and suggest books.
- **Club organizer:** coordinates meetings, maintains club records, and invites or removes members.

### Roles

| Role | Capabilities |
|---|---|
| Club owner | All club administration; manage admins, membership, club settings, and records. |
| Club admin | Manage events, members/invitations, shared book history, recommendations, and club details. Cannot transfer ownership unless explicitly granted. |
| Member | Read club content; edit their own profile; RSVP; add recommendations; optionally suggest corrections. |

Roles are scoped to an individual club. The same person may be an owner in one club, an admin in another, and a regular member in a third. For a small club, an owner and one or two admins should be sufficient. Avoid overcomplicated permissions in the MVP.

### Account and club lifecycle

- A person can create an account with Google sign-in without already having a club invitation.
- After sign-in, the person can create a private club or join an existing club using a valid invitation.
- A club creator becomes the owner of that club through a trusted, atomic creation flow; the browser must not be able to assign itself an owner role by directly writing Firestore documents.
- A person may create and belong to multiple clubs. The MVP has no paid tier or product-level club limit; add reasonable abuse protection/rate limiting to club creation.
- Club names are entered by the club creator during setup. The app operator does not need Becca’s club name or member list to build or test the product.
- Clubs are private by default. There is no public club directory or search in the MVP; existing clubs are joined by invitation.
- The app has its own product brand/name, separate from every customer-created club name. Keep the product name as a placeholder until naming and availability checks are completed.
- If a member leaves one club, remove that membership/profile and revoke access to that club. Preserve shared club records and anonymize the departed member’s attribution as “Former member.” Account deletion removes the account and memberships across all clubs and anonymizes retained shared contributions.
- An owner must transfer ownership to an active member before leaving while other members remain. If no members remain, archive the club; permanent deletion is a separate, explicit owner action.

## 6. Information architecture

### Primary navigation

The club switcher/create-club control sits above the club navigation: choose one of the member’s clubs, create a club, or accept an invitation to another club.

1. **Home** — next event, currently reading/recent read, and a small recommendations preview for the currently selected club.
2. **Events** — upcoming and past events, event details, venue/location, and RSVP status.
3. **Members** — club directory and member profile pages.
4. **Books** — shared reading history, with filters/search.
5. **Recommendations** — member-submitted suggestions and their status.
6. **Settings** — personal profile, club settings for admins, invitations, and account actions.

On small screens, use a compact menu or bottom navigation. The main actions should remain reachable with one or two taps.

## 7. MVP requirements

Priority key: **P0** = launch blocker, **P1** = valuable shortly after launch, **Later** = intentionally out of initial scope.

### 7.1 Authentication, onboarding, and club access

- **AUTH-01 (P0):** Sign in with Google using Firebase Authentication.
- **AUTH-02 (P0):** A signed-in user must have active membership in a specific club to read that club’s data.
- **AUTH-03 (P0):** An authenticated user can create a new private club and becomes its owner through a trusted server-side/transactional flow. Authentication alone does not grant access to any existing club.
- **AUTH-04 (P0):** An authenticated user can join an existing club only with a valid owner/admin invitation. Show a clear invitation-required state when they try to access a club they do not belong to.
- **AUTH-05 (P0):** Owners/admins can create and revoke invitations. Links must be unguessable, revocable, and optionally expire or have a use limit.
- **AUTH-06 (P0):** A signed-in user can list and switch among their clubs, create another club, and leave a club subject to owner-transfer/last-owner safeguards.
- **AUTH-07 (P0):** Club creation must not create a publicly discoverable club or expose the new club’s data to other users.
- **AUTH-08 (P0):** A member can sign out and request account/data deletion. Account-wide deletion must account for membership and authored records across all of the user’s clubs.

### 7.2 Home/dashboard

- **HOME-01 (P0):** Show the next upcoming event, including date/time and venue label/address as appropriate.
- **HOME-02 (P0):** Show a clear empty state if no event is scheduled, with an admin action to create one.
- **HOME-03 (P1):** Show the latest book added to club reading history and a small set of recent recommendations.
- **HOME-04 (P1):** Use a restrained activity summary (for example “3 books read this year”), not an engagement feed.

### 7.3 Events

- **EVT-01 (P0):** Admins can create, edit, cancel, and delete events.
- **EVT-02 (P0):** Event fields: title, start date/time, optional end time, venue name, venue details/address or online-meeting instructions, host/organizer, notes, and status.
- **EVT-03 (P0):** Members can view upcoming and past events.
- **EVT-04 (P1):** Members can RSVP with a small set of statuses: Going, Maybe, and Can’t make it. Members may change their own RSVP.
- **EVT-05 (P1):** Admins can view an event’s RSVP list. Members can see the club’s RSVP list only if the club chooses that behavior.
- **EVT-06 (P1):** Provide an “Add to calendar” link/file (ICS) for an event.
- **EVT-07 (P0):** Event location is visible only to authenticated club members. Do not publish event addresses in public metadata or search indexes.
- **EVT-08 (P1):** Past events remain available as club history, unless an admin archives/removes them.

### 7.4 Member directory and profiles

- **MEM-01 (P0):** Members can browse a directory of current club members.
- **MEM-01a (P0):** Member profile details and roles are scoped to the current club; do not assume one global club profile for a person who belongs to several clubs.
- **MEM-02 (P0):** A member can edit their own profile; admins can manage membership status and basic account access.
- **MEM-03 (P0):** Profile fields should include display name and optional avatar, favorite books/authors, genres, hobbies/interests, and a short “about me” field.
- **MEM-04 (P0):** Profiles should make it explicit which details are shared with club members. Optional fields stay blank until the member chooses to add them.
- **MEM-05 (P0):** Provide a location field only with clear granularity choices, such as city/area, preferred meetup area, or “not shared.” Exact home address should not be a default field.
- **MEM-06 (P0):** Do not collect precise live location, home address, birth date, or phone number for the MVP.
- **MEM-07 (P1):** Let members optionally add gift-friendly preferences (for example favorite treats or preferred genres) only after the club confirms this is desired. Make these optional and clearly labeled.
- **MEM-08 (P1):** Profile search should support name and, where feasible, interests/genres.
- **MEM-09 (P0):** A departing member loses access to club data. The owner can decide whether to retain historical attribution or anonymize it, subject to the club’s deletion policy.

**Important privacy implementation note:** Firestore security rules cannot hide selected fields from a document after that document has been read. Do not rely on client-side display toggles for confidentiality. Keep club-visible profile fields in a club-member-readable document and keep sensitive/private fields in a separate document with stricter rules. The MVP should avoid storing unnecessary secrets at all.

### 7.5 Shared books/read history

- **BOOK-01 (P0):** Members can browse the list of books read by the club.
- **BOOK-02 (P0):** Each club reading entry can store a book, date/period read, optional discussion/event association, optional rating or club note, and who added it.
- **BOOK-03 (P0):** Admins can add, edit, and remove official reading-history entries. Members may submit a correction/suggestion if the club wants member-managed records.
- **BOOK-04 (P0):** Search/filter by title, author, genre, and year read.
- **BOOK-05 (P0):** Book records should include title, author(s), cover thumbnail if available, publication year, ISBN/external ID if available, and source/provider metadata.
- **BOOK-06 (P0):** If lookup fails or returns the wrong edition, a member/admin can enter or correct book details manually.
- **BOOK-07 (P1):** Show a book detail view with club-specific notes and reading dates, distinct from publisher-provided metadata.

### 7.6 Recommendations

- **REC-01 (P0):** A member can add a recommendation with a selected or manually entered book, recommender, and optional reason/comment.
- **REC-02 (P0):** Recommendations have a simple status: Suggested, Shortlisted, Chosen, Read, or Passed.
- **REC-03 (P0):** Members can browse and search recommendations.
- **REC-04 (P1):** Admins can change recommendation status; the member who submitted can edit their own recommendation.
- **REC-05 (P1):** Avoid turning the recommendation list into a voting system unless the club asks for voting. If voting is added, make the rules and result visibility explicit.

### 7.7 Book search and metadata lookup

- **LOOKUP-01 (P0):** Book entry supports title/author type-ahead search with a 300–500 ms debounce, a minimum useful query length, stale-request cancellation/ignoring, and visible loading/error states.
- **LOOKUP-02 (P0):** Search the selected club’s saved book catalog first and show existing matches so the same book can be reused without another external lookup or re-entry. Club catalog matches and external catalog results must be clearly distinguished.
- **LOOKUP-03 (P0):** On a catalog miss, search an external book metadata API and show a short, relevant result list. Each result should display title, author(s), publication year/date, edition/ISBN where available, and a cover thumbnail only when the provider supplies one.
- **LOOKUP-04 (P0):** Selecting an external result prefills a reviewable book record with provider metadata (for example title, authors, ISBN, publisher, publication date, description, page count, categories, language, cover URL, and provider ID when supplied). Fields may be missing; do not imply every provider has every field.
- **LOOKUP-05 (P0):** Before adding a book to a club’s catalog/history/recommendations, let the user verify the match—especially the edition—and confirm/save. Do not create permanent catalog records for every search query or keystroke.
- **LOOKUP-06 (P0):** Reuse a saved book record when adding the same book to reading history or recommendations. New reading-history and recommendation records reference the reusable club-scoped book ID instead of duplicating all metadata.
- **LOOKUP-07 (P0):** Always offer manual entry and editing. External catalog data can be incomplete, duplicated, inaccurate, or edition-specific. Manual books can later be matched to a catalog result without losing club notes/history.
- **LOOKUP-08 (P1):** Allow ISBN search/paste. Barcode scanning is a later enhancement.
- **LOOKUP-09 (P0):** If no external result matches, show “Add manually” without blocking the rest of the workflow. If the provider is unavailable, existing club catalog search and manual entry continue working.

### Book metadata provider decision

Public catalog APIs exist; the app does not need to build or maintain its own global bibliography to deliver type-ahead book entry.

- **Primary candidate: Google Books API.** Its documented public volumes search supports title/author terms and ISBN queries, and volume records can include authors, publisher, publication date, identifiers, page count, categories, description, language, and image links. Availability varies by book/edition and region. Public-data requests require an API key or OAuth token; use the narrowest available key restrictions and check current project quota before launch. The provider’s result is a suggestion, not ground truth.
- **Optional fallback candidate: Open Library Search API.** It provides work/edition-oriented search and identifiers, but Open Library asks apps to make human-facing, low-volume requests, cache responses, identify the application with a User-Agent/contact, and avoid using the API as high-traffic commercial infrastructure. Do not make it a high-volume production dependency without reviewing its current usage guidance and obtaining any needed approval.
- **MVP recommendation:** Start with Google Books as the single external provider and manual entry as the reliable fallback. Keep a provider adapter boundary so Open Library can be evaluated later; do not fan every query out to multiple catalogs by default.
- Cache only user-selected metadata in the club’s saved catalog and/or use a short-lived, bounded search cache if permitted by provider terms. Respect provider attribution, image-use/display requirements, and metadata retention terms. Do not copy or republish book descriptions/covers beyond permitted use.
- Avoid transmitting club names, member profiles, recommendations, or private club notes to the catalog provider. Send only the minimum search string/ISBN needed to look up public bibliographic data.

Official references checked for this plan:

- [Google Books API — Using the API](https://developers.google.com/books/docs/v1/using)
- [Google Books API — volumes.list](https://developers.google.com/books/docs/v1/reference/volumes/list)
- [Open Library APIs and usage guidelines](https://openlibrary.org/developers/api)
- [Open Library Search API](https://openlibrary.org/dev/docs/api/search)

### 7.8 Secret Santa / gift exchanges (future phase)

The transcript describes gift exchanges as a reason to remember member preferences, not as a fully specified matching workflow. Keep the first version to optional, member-controlled interests unless the club confirms a matching feature is needed.

Potential later requirements:

- Admin creates an exchange with dates, participant list, budget, and rules.
- Participants explicitly opt in and enter exchange-specific preferences/wishlist.
- Organizer generates a one-to-one assignment without self-matches or duplicates.
- Each assignment is readable only by the assigned giver and authorized organizer; recipients must not see who drew them.
- No address collection by default. If shipping addresses are truly needed, use a separate, tightly restricted, short-retention flow and delete them after the exchange.
- Clear opt-out, cancellation, and reroll behavior, with an audit record for admin actions.

Do not place Secret Santa assignments in a club-readable profile or event document.

## 8. Key user journeys

### Journey A: Join the club

1. Member opens an invitation link.
2. App explains the club name and that membership grants access to club information.
3. Member signs in with Google and reviews the privacy summary.
4. App creates their membership record and asks for a display name/profile details.
5. Member can skip optional fields and is taken to the dashboard.

### Journey B: Find the next meeting

1. Member opens Home or Events.
2. Upcoming events are ordered by start time.
3. Member opens an event to see date, venue, notes, host, and (if enabled) RSVP list.
4. Member can RSVP and optionally add the event to their calendar.

### Journey C: Add a book the club read

1. Admin opens Books and selects “Add club read.”
2. Admin types a title/author. The app first offers saved books from this club, then external catalog matches as they arrive.
3. Admin selects a saved book, selects an external result to import its metadata, or chooses manual entry; they confirm/correct the title, author, and edition.
4. App reuses or creates one book record in this club’s catalog, then adds the reading date/period and optional discussion notes as a separate reading-history entry.
5. The reading entry appears in history; the catalog book can be reused in another read or recommendation without retyping or another external lookup.

### Journey D: Add a recommendation

1. Member opens Recommendations and chooses “Suggest a book.”
2. Member searches the club catalog, then the external catalog if needed; selecting a result prefills real bibliographic metadata. Manual entry remains available.
3. Member adds an optional note about why they recommend it.
4. App adds it as Suggested and attributes it to the member.
5. Admin can later shortlist, choose, mark read, or pass on it.

### Journey E: Find a thoughtful gift idea

1. Member opens another member’s profile.
2. The page shows only details that member chose to share with the club.
3. Member may use interests/hobbies/favorite books as inspiration.
4. No private address or exchange assignment is exposed.

## 9. UX and content guidance

- Use plain labels: “Books we’ve read,” “Ideas for future reads,” “Member interests.”
- Distinguish club-specific fields from external book metadata.
- Explain when a location is a venue versus a member’s general area.
- Avoid implying all members must complete a profile.
- Use empty states that explain the purpose and next action (for example, “No recommendations yet—be the first to suggest a book”).
- Confirm destructive actions such as deleting an event or reading-history entry.
- Support keyboard navigation, visible focus, readable contrast, screen-reader labels, and responsive layouts.
- Display dates/times in the member’s local timezone while storing canonical timestamps.

## 10. Recommended technical plan

### Application stack

- **Frontend:** React + TypeScript, responsive web app. A Vite SPA is a straightforward fit for this authenticated, data-oriented product; choose a framework with server rendering only if the product later needs it.
- **Hosting:** Firebase Hosting for the initial SPA.
- **Authentication:** Firebase Authentication with Google provider. Use redirect-based auth where popups are unreliable, especially on mobile browsers.
- **Database:** Cloud Firestore.
- **Server-side functions:** Firebase Cloud Functions (or equivalent trusted backend) for atomic club creation/owner bootstrap, invitation redemption, synchronized membership indexes, catalog proxy/caching if needed, privileged admin actions, and future gift-exchange logic.
- **Abuse protection:** Firebase App Check; rate-limit invite redemption and catalog lookup endpoints where practical.
- **Optional file storage:** Firebase Storage for avatars only if externally hosted Google profile images are not sufficient. Restrict uploads by member, size, and MIME type.
- **Environments:** Separate Firebase projects for development/staging and production; do not test rules only against production data.

### High-level architecture

Browser client → Firebase Authentication → Firestore (membership-scoped reads/writes).  
Browser client → HTTPS Callable/Function for operations that should not be trusted to clients (club creation, invite redemption, privileged actions, provider-protected lookup if configured).  
Catalog provider → server-side lookup adapter → normalized book selection returned to client; persist a book only after user confirmation.

### Initial Firestore structure

Use `clubs/{clubId}` as a tenant boundary from the first release. Every club-owned record—including membership profile, events, reading history, books, recommendations, and invitations—must be scoped beneath its club. A signed-in account can have memberships in several clubs.

```text
users/{uid}
  displayName, photoURL, createdAt, updatedAt

users/{uid}/clubMemberships/{clubId}
  role, status, clubNameForSwitcher, joinedAt
  (minimal membership index; write/maintain through trusted server code)

clubs/{clubId}
  name, description, timezone, createdAt, createdBy, status

clubs/{clubId}/members/{uid}
  displayName, photoURL, role, status, joinedAt,
  favoriteAuthors[], favoriteBooks[], genres[], hobbies[], about,
  sharedLocationLabel?, profileUpdatedAt

clubs/{clubId}/memberPrivate/{uid}
  (optional, only if truly needed; not readable by ordinary members)

clubs/{clubId}/events/{eventId}
  title, startsAt, endsAt?, timezone, venueName, venueAddress?,
  onlineDetails?, hostUid?, notes, status, createdBy, createdAt, updatedAt

clubs/{clubId}/events/{eventId}/rsvps/{uid}
  status, updatedAt

clubs/{clubId}/books/{bookId}
  title, authors[], subtitle?, publisher?, publishedDate?, description?,
  isbn10?, isbn13?, pageCount?, categories[], language?, coverURL?,
  provider, providerWorkId?, providerEditionId?, createdAt, updatedAt

clubs/{clubId}/readingHistory/{entryId}
  bookId, readAt?, discussionEventId?, clubRating?, clubNotes?,
  addedBy, createdAt, updatedAt

clubs/{clubId}/recommendations/{recommendationId}
  bookId, recommendedBy, note?, status,
  createdAt, updatedAt, statusUpdatedBy?

clubs/{clubId}/invitations/{invitationId}
  tokenHash, createdBy, createdAt, expiresAt?, maxUses?, useCount,
  revokedAt?, roleToGrant
```

Notes:

- `users/{uid}` is a minimal account-level record, not a public profile. Club-visible interests and location belong in each club’s member profile.
- `users/{uid}/clubMemberships/{clubId}` supports the club switcher; it is a denormalized index, not the authorization source of truth. The active membership under `clubs/{clubId}/members/{uid}` is authoritative. Maintain both through trusted transactional/server code and test consistency.
- Club creation must be a trusted, atomic operation that creates the club, its owner membership, and the owner’s membership index together. Never allow a client to create an arbitrary club document with itself as owner.
- All list/query paths and Firestore rules must be tenant-scoped. A club ID supplied by the client is never proof of membership.
- Do not store the raw invitation token; store a hash or use another secure redemption design.
- Put raw invitation tokens in the URL fragment (for example `/#invite=...`), not the query string, so the token is not sent in HTTP requests or referrer headers. Never log invitation URLs/tokens.
- Keep event RSVP records in a subcollection rather than an ever-growing map on the event.
- A book metadata record can be reused by both reading history and recommendations. A reading-history entry represents a club-specific act of reading and should remain separate from the bibliographic record.
- Store timestamps in Firestore Timestamp form and use server timestamps for audit fields.
- Keep API responses and external provider fields minimal; save only the fields the app needs and is permitted to retain.
- Keep book records club-scoped in the MVP. Any future cross-club catalog/cache must be deliberately designed so it shares only permitted bibliographic metadata and never leaks private club activity.

### Security and privacy requirements

- Require Firebase Auth for every non-public route and every club-data operation.
- Firestore rules must verify both authentication and active membership in the specific club for every read/write.
- Cross-club isolation is a P0 security property: membership in Club A grants no access to Club B. Test with at least two synthetic clubs and accounts with different role combinations.
- Trusted club-creation logic must rate-limit or otherwise mitigate automated club spam and must initialize owner membership atomically.
- Users can update only their own member profile; they cannot change their own role, membership status, or another member’s profile.
- Only owner/admin roles can manage events, membership, invitations, and official reading-history records (unless the club later chooses member-managed history).
- Members can create/update their own RSVP and recommendation, subject to allowed-field validation.
- Validate field types, maximum string lengths, enum values, and immutable fields in rules or trusted server code.
- Never rely on a hidden UI button as authorization. Enforce every permission in Firestore rules or trusted functions.
- Separate any sensitive profile/private data from data visible to all members. Prefer not to collect exact location or shipping address at all.
- Use least-privilege Firebase IAM for functions and service accounts. Keep private API credentials out of the frontend and repository.
- Do not log profile contents, addresses, invite tokens, or exchange assignments in analytics or error logs.
- Provide a privacy notice that states what is stored, who in the club can see it, and how to request deletion.
- Test rules with the Firebase Emulator Suite, including non-member, member, admin, and cross-club access cases.
- On member departure, remove the active membership/profile and revoke access; anonymize retained shared contribution attribution. Account deletion applies across all clubs.
- Prevent the last active owner from leaving an active club. Require an ownership transfer if other members remain; allow an empty club to be archived and make permanent deletion a separate explicit action.

## 11. Acceptance criteria for MVP

1. A non-authenticated visitor cannot read any club data.
2. A new authenticated Google user can create a private club and receives owner access only to that club through trusted creation logic.
3. An authenticated user who is not a member of a given club cannot read that club’s events, members, books, or recommendations.
4. A member of Club A cannot read or write Club B data unless separately invited to Club B; this is tested across every data collection.
5. An invited user can join the invited club once, and revoked/expired invitations cannot grant access.
6. A user with multiple memberships can list/switch clubs without leaking data between them.
7. A member can edit their own allowed profile fields but cannot edit another member’s profile or elevate their role.
8. A member can view club-visible profiles and event locations; no member can retrieve a separately stored private field without authorization.
9. An admin can create/edit/cancel an event and a member can view the saved details on desktop and mobile.
10. Members can search club reading history and recommendations by title/author; the empty state and no-results state are understandable.
11. A catalog lookup failure does not block manual book entry.
12. Duplicate selection or repeated button submission does not create duplicate history entries accidentally; show confirmation or use idempotent submission where appropriate.
13. Firestore rules tests cover all role-based reads/writes and cross-club isolation before production release.
14. Account sign-out works, and the privacy/deletion process accounts for memberships and authored content across multiple clubs.

## 12. Non-functional requirements

- **Responsive:** usable on current mobile and desktop browsers; mobile is a first-class use case for checking event details.
- **Performance:** primary screens should render promptly on typical mobile connections; paginate longer lists and avoid fetching every record at once.
- **Reliability:** Firestore operations show clear loading, success, empty, and recoverable error states.
- **Accessibility:** target WCAG 2.2 AA practices for contrast, keyboard access, labels, focus, and status announcements.
- **Security:** no public database access; rules are tested in CI/staging before deploy.
- **Data integrity:** use server timestamps, controlled enum values, and confirmation for destructive edits.
- **Maintainability:** isolate catalog provider logic and centralize role/permission helpers; keep security rules and data-model documentation in source control.
- **Privacy:** collect only data with an explicit feature purpose, with clear visibility expectations and a documented retention/deletion approach.

## 13. Analytics and success measures

Keep analytics minimal and avoid capturing profile text, book-club notes, addresses, or other user-generated content.

### MVP success indicators

- Invited members successfully complete sign-in and join.
- Most active members can find the next event and view its location without help.
- The club’s previously read books are entered and searchable.
- Members submit recommendations and can see their status.
- Organizers report less reliance on separate messages/spreadsheets for event and book records.
- No unauthorized access to private club data is observed in security testing or incident reports.

### Candidate event-level metrics (opt-in and privacy-conscious)

- `invitation_redeemed`
- `event_viewed` (without logging address/details)
- `rsvp_updated`
- `book_lookup_succeeded` / `book_lookup_no_results`
- `reading_entry_created`
- `recommendation_created`

Do not define success as time spent in the app; this should be a useful utility, not an attention-maximizing feed.

## 14. Delivery roadmap

### Phase 0 — Confirm platform and club rules

- Confirm the multi-club platform model: self-service club creation, invitation-only joining of existing clubs, and no public club directory for MVP.
- Decide who may invite members and who maintains the official read list/events.
- Agree what “location for each member” means; recommend city/meetup area only, optional and member-controlled.
- Confirm whether recommendations need voting or only status tracking.
- Decide whether Secret Santa means profile inspiration only or a future assignment workflow.

### Phase 1 — Foundation

- Create Firebase development/staging projects and app shell.
- Set up Google Authentication, membership/invitation flow, core Firestore structure, and tested rules.
- Implement responsive navigation, dashboard empty states, and basic profile editing.

### Phase 2 — Useful club hub (MVP)

- Member directory and member profiles.
- Event creation/viewing and location display.
- Book catalog lookup plus manual fallback.
- Shared reading history and recommendations.
- Basic admin controls, error/empty states, accessibility pass, and privacy/deletion documentation.

### Phase 3 — Quality and launch

- Emulator-based authorization tests for cross-club isolation and end-to-end tests for account creation, club creation/join/switch, event, and book workflows.
- Mobile browser testing; test slow networks and catalog-provider failures.
- Import initial member list, events, and books with organizer review/consent.
- Pilot with the book-club organizer and a few members; fix confusing permissions and data-entry friction.
- Launch the platform; Becca creates her club from the website and invites its members. Monitor reliability, lookup quota, and feedback.

### Phase 4 — Optional enhancements (only after feedback)

- Calendar export/reminders (notifications should be opt-in).
- Club voting or lightweight polls for choosing the next book.
- ISBN barcode scan.
- Secret Santa exchange management with strict assignment privacy.
- Additional club roles if real demand appears.
- Import/export of club records for organizer continuity.

## 15. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Members do not want personal information stored | Make fields optional, explain visibility, let members edit/delete, and avoid collecting unnecessary data. |
| “Location” is interpreted as home address | Default to city/area or meetup preference; explicitly exclude exact home addresses from MVP. |
| Invite links are forwarded or leaked | Expire/revoke links, limit uses, require Google sign-in, and let admins remove members. Consider one-time invitation codes. |
| Firestore rules accidentally expose all club data | Deny by default; require membership checks on every collection; test with Emulator Suite and cross-club cases. |
| Book API returns wrong editions or incomplete authors | Show enough metadata to choose, allow editing/manual creation, and store provider/ID for traceability. |
| Catalog API quota/availability changes | Keep an adapter boundary, debounce requests, cache selected metadata appropriately, and keep manual entry available. |
| Data becomes stale or nobody maintains it | Keep admin workflows fast; allow members to propose edits; establish a clear organizer owner. |
| Gift-exchange information leaks | Keep exchange preferences/assignments separate from general profiles and defer the feature until permissions are designed and tested. |

## 16. Open questions for the book-club owner

These should be answered before finalizing implementation details:

1. The platform is multi-club with self-service club creation and invitations for joining existing clubs; this direction is confirmed.
2. What does “a location for each member” mean: city/area, preferred meetup area, or something more precise? The recommended default is optional city/area only.
3. Should all members be able to create events and add official books, or should those actions be limited to organizers?
4. Do members need RSVP functionality, or is an event list with location enough for the first release?
5. Should recommendations only be collected, or should the club vote/shortlist them?
6. Which profile details would actually help with Secret Santa? Which should be visible to the whole club, and which—if any—should be exchange-only?
7. Should the app send reminders, or is calendar export sufficient?
8. Who will own the Firebase project and administer the product long-term?
9. What product brand/name should be used? Club creators enter their own club names, so the product operator does not need Becca’s club name to build or test the product.

## 17. Recommended MVP decision

Build a multi-club platform with Google sign-in, self-service private club creation, invitation-based joining of existing clubs, a club switcher, and strict tenant isolation. Within each club, provide member-controlled profiles, upcoming/past events, searchable club reading history, and member-submitted recommendations. Use Google Books lookup behind an adapter with manual entry as a first-class fallback. Keep member location broad and optional, omit exact home addresses, and defer Secret Santa matching until the group confirms its rules and privacy expectations. Use a synthetic test club and synthetic members/books during development; Becca or another club owner enters their own club name and creates their club after launch.

This delivers the core idea from the recording without making the first release depend on sensitive profile data or a more complex exchange workflow.
