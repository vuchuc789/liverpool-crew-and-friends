# Tools and Bill Splitter Design

## Intent

Add a **Tools** section to the site header and a stateful bill splitter for the
Liverpool Crew & Friends. Members can create named split groups, add other
members as participants, record shared additions (who paid, who was involved,
GBP amount, note), and see everyone's current balance plus a settlement plan
that uses the fewest possible bank transfers.

Bill-splitter state is persisted in Postgres so every participant sees the same
running ledger across sessions and devices. All permissions are enforced
server-side from the authenticated session and current database state.

Why: the crew already uses the site for photos and games; a shared bill
splitter gives them a durable tool for trips, dinners, and group expenses
without needing a separate app.

## Goals

- Add a `Tools` navigation link to both the desktop header nav and the mobile
  header menu, plus the mobile menu's current-page label mapping.
- Add `/tools` as a tools index page with a Bill Splitter entry, and
  `/tools/bill-splitter` as the splitter lobby.
- Support multiple named split groups. Any signed-in member or admin can create
  a group; the creator becomes the group owner and is automatically a
  participant.
- Participants are existing site users with role `member` or `admin` (never
  `guest` and never anonymous/free-text names). The group owner/admin manages
  the participant list.
- Any participant can record an addition, including on someone else's behalf.
  An addition contains:
  - who paid (must be a current participant),
  - who was involved (one or more unique current participants),
  - amount in British pounds, stored as integer pence,
  - a required note.
- Each addition is divided evenly among the involved participants. The payer
  receives credit for the full amount and every involved participant is debited
  their share. The payer may or may not be involved in the addition.
- Edit/delete of an addition is allowed only for the group owner, the addition's
  creator (the "adder"), or a site admin.
- Show current balances for every participant, computed from all current
  entries (no stored/materialized balances).
- Show a suggested settlement plan using the minimum number of transfers for
  the current balances (exact for up to 20 non-zero balances, deterministic
  greedy fallback above that).
- Admins can view all split groups (to exercise "admin can do all") and manage
  groups, participants, and entries.

## Non-goals

- Guest or anonymous access, public read-only links, or adding non-site users
  by free-text name.
- Payment processing, bank integrations, marking a transfer as paid, or
  transaction history/snapshots of past settlement plans.
- Multiple currencies, per-item line items, receipts/attachments, recurring
  bills, or notifications/reminders.
- Real-time updates (WebSockets/SSE) between open browsers; participants reload
  or refetch after actions.
- Group-level activity feed, audit log, chat, or expense categories.
- Custom split ratios or per-person amounts within one addition; every addition
  is an even split among its involved set.

## Anti-goals

- Never trust client-supplied permissions, participant membership, payer, or
  amounts; validate every request server-side from the session and database.
- Never store or calculate money with floating-point values; all persistence and
  computation uses integer pence.
- Never expose a split group to a member who is not a participant (non-admin),
  or to signed-out/guest users.
- Never allow a guest or arbitrary free-text person to be added as a
  participant.
- Never allow removing a participant who is referenced by any entry, or the
  group owner, in a way that would corrupt balances or history.
- Never allow a participant to edit/delete another user's addition unless they
  are the group owner or an admin.
- Never expose user email addresses in the member picker or snapshot payloads;
  use id, name, and nickname only.

## Constraints

- Existing stack: Next.js 16.5.3 App Router, React 19.3.1, Tailwind CSS 4,
  TypeScript, Node 26, pnpm 12.31, Drizzle ORM + `pg`/Postgres, Better Auth
  database sessions, Vercel deploy via GitHub Actions.
- Follow existing patterns: auth-gated pages call `await connection()` and
  `export const instant = false`; pages use `requireMember()`; JSON API routes
  use `getRequestUser(request)` and return `Response.json`.
- Only `member`/`admin` roles can access Tools pages and APIs. Signed-out users
  redirect to `/login` (pages) or receive `401` (APIs); `guest` redirects to
  `/pending` (pages) or receives `403` (APIs).
- Money displayed in British pounds (`Intl.NumberFormat("en-GB", { style:
  "currency", currency: "GBP" })`). Input accepts pounds with up to two decimal
  places and is converted to integer pence.
- Input limits: group name trimmed 1–80 characters; note trimmed 1–200
  characters; amount positive integer pence up to £1,000,000
  (`100_000_000` pence).
- Existing theme tokens and components are used; no new dependencies are
  required.
- Existing schema uses `db/*-schema.ts` files re-exported from `db/schema.ts`;
  migrations are generated with `pnpm db:generate` and applied with
  `pnpm db:migrate` in deploy.

## Approaches considered

1. **Postgres tables + JSON API routes + client components (chosen).** Matches
   the existing Codenames/auth/admin implementation, keeps all multi-user state
   server-side, supports server-side authorization and verification with route
   tests, and needs no new infrastructure.
2. **Server Actions with form state.** Less code for mutations, but diverges
   from the existing JSON API/client-fetch pattern and makes permission/error
   behavior harder to test consistently with the rest of the repo.
3. **Browser-local state (localStorage).** Simplest to build, but rejected
   because the user requires database persistence, shared participants, and
   server-enforced edit/delete ownership.

Settlement algorithm options:

1. **Exact zero-sum partition DP up to 20 non-zero balances, greedy fallback
   above that (chosen).** Guarantees the least transfers for realistic crew
   sizes while staying bounded in memory/time.
2. **Greedy largest-debtor/largest-creditor only.** Simpler, but can produce
   more transactions than necessary; does not satisfy "least transactions"
   strictly.

## Design

### Data model

Add `db/bill-splitter-schema.ts` and re-export from `db/schema.ts`:

- `bill_splits`
  - `id`: uuid, default random, primary key
  - `name`: text, not null
  - `ownerId`: text, not null, references `users.id` (`ON DELETE RESTRICT`)
  - `createdAt`, `updatedAt`: timestamptz, default now, not null
  - index on `ownerId`
- `bill_split_participants`
  - `splitId`: uuid, not null, references `bill_splits.id` (cascade delete)
  - `userId`: text, not null, references `users.id` (`ON DELETE RESTRICT`)
  - `joinedAt`: timestamptz, default now, not null
  - primary key `(splitId, userId)`
  - index on `userId`
- `bill_split_entries`
  - `id`: uuid, default random, primary key
  - `splitId`: uuid, not null, references `bill_splits.id` (cascade delete)
  - `paidById`: text, not null, references `users.id` (`ON DELETE RESTRICT`)
  - `createdById`: text, not null, references `users.id` (`ON DELETE RESTRICT`);
    the user who added the entry (the "adder"), preserved when owner/admin edits
  - `amountPence`: integer, not null, positive
  - `note`: text, not null
  - `createdAt`, `updatedAt`: timestamptz, default now, not null
  - indexes on `splitId`, `paidById`, `createdById`
- `bill_split_entry_participants`
  - `entryId`: uuid, not null, references `bill_split_entries.id` (cascade
    delete)
  - `userId`: text, not null, references `users.id` (`ON DELETE RESTRICT`)
  - primary key `(entryId, userId)`
  - index on `userId`

All membership/amount/note rules are validated in the application layer; the
schema keeps integer pence and foreign-key integrity. Entry writes and
participant changes are validated against current rows immediately before
mutation.

There is no user account deletion flow in the site today. User references use
`ON DELETE RESTRICT` so that if account deletion is ever added, deleting a user
who owns or appears in splitter history fails loudly instead of silently
deleting groups/entries and changing other participants' balances. Deleting
groups/entries cascades through their own child rows as usual.

If an existing participant is later demoted to `guest`, their participant row
and historical entries remain intact and still count toward balances; they lose
access because of the global Tools guard, and cannot be removed while
referenced by an entry. Promoting them back to `member` restores access. If a
group owner is demoted, admins can still manage the group; ownership transfer
is not part of this feature.

### Domain modules

Create `lib/bill-splitter/`:

- `types.ts`: shared types:
  - `BillSplitterError` with codes `BAD_REQUEST | FORBIDDEN | NOT_FOUND |
    CONFLICT` and a user-facing message.
  - `BillSplitMember = { id, name, nickname }`.
  - `BillSplitEntry = { id, paidById, involvedUserIds, amountPence, note,
    createdById, createdAt, updatedAt }`.
  - `BillSplitSnapshot`: group (id, name, ownerId, timestamps, participants),
    entries, balances (`{ userId, balancePence }[]`), settlements
    (`{ fromUserId, toUserId, amountPence }[]`), and viewer capabilities.
  - `BillSplitSummary` for lobby list (`id`, `name`, `ownerId`,
    `participantCount`, `entryCount`, `isParticipant`, `isOwner`).
- `money.ts`:
  - `MAX_AMOUNT_PENCE = 100_000_000`.
  - `parsePoundsToPence(input: string): number | null` — accept trimmed decimal
    pounds with up to two decimal places (`12`, `12.5`, `12.50`), reject
    non-positive/invalid/over-max values. No floating-point conversion: parse
    integer and fractional digits directly.
  - `formatPence(pence: number): string` — `Intl.NumberFormat("en-GB", {
    style: "currency", currency: "GBP" })`; display two decimals.
- `splitting.ts`:
  - `sortIds(ids)` and `calculateShares(amountPence, involvedUserIds)`:
    deduplicate/reject empty, sort involved user ids lexicographically, divide
    `amountPence` by count, give the first `amountPence % count` users one extra
    penny. Result maps each user to their exact share; shares always sum to
    `amountPence` and are stable regardless of UI ordering.
- `balances.ts`:
  - `calculateBalances(participantIds, entries)`: for each participant,
    `paid total − sum of shares owed`. Every entry credits `paidById` by the
    full `amountPence` and debits each involved user by their share. Sum of all
    balances is always zero; includes zero-balance participants.
- `settlement.ts`:
  - `suggestSettlements(balances)`: ignore zero balances.
  - For `m <= 20` non-zero balances, run the exact zero-sum partition DP: for
    each subset compute its balance sum; `best[mask] = max over i in mask of
    best[mask ^ (1 << i)] + (sum(mask) === 0 ? 1 : 0)`; `best[full]` is the
    maximum number `G` of zero-sum groups. Reconstruct nested zero-sum masks and
    derive the partition groups. Within each group, repeatedly match the
    largest debtor with the largest creditor for `min(debt, credit)` (ties by
    user id) to produce `groupSize - 1` transfers; total transfers is `m - G`,
    which is minimal.
  - For `m > 20`, run the same largest-debtor/largest-creditor greedy matching
    across all non-zero balances; this is deterministic and practical but not
    guaranteed minimal.
  - Transfers are `fromUserId` (negative balance debtor) → `toUserId` (positive
    balance creditor) with positive `amountPence`.
- `permissions.ts`:
  - `canViewSplit(user, split, participantIds)`: admin, or participant.
  - `canAddEntry(user, participantIds)`: admin, or participant.
  - `canManageGroup(user, ownerId)` / `canManageParticipants(user, ownerId)`:
    admin or owner.
  - `canModifyEntry(user, entry, ownerId)`: admin, group owner, or
    `entry.createdById === user.id`.
- `store.ts`: Drizzle operations and snapshot building:
  - list visible groups (participant groups for members; all groups for
    admins), create group (insert split + owner participant), get snapshot
    (group, participants with `nickname ?? name`, entries, balances,
    settlements, viewer capabilities), rename group, delete group, add/remove
    participant, create/update/delete entry.
  - Validate on every mutation:
    - Group name trimmed 1–80 chars.
    - Add participant: target user exists and has role `member` or `admin`;
      not already a participant.
    - Remove participant: actor is owner/admin; target is not owner; target is
      not referenced by any entry as `paidById`, `createdById`, or in
      `bill_split_entry_participants`; otherwise `CONFLICT`.
    - Entry create: actor is participant or admin; `paidById` is a current
      participant; `involvedUserIds` is non-empty, unique, and all current
      participants; `amountPence` is a safe positive integer ≤ max; note
      trimmed 1–200 chars.
    - Entry update: actor can modify the entry; same field validation against
      current participants; `createdById` is unchanged; update `updatedAt`.
    - Entry delete / group delete: existence + permission checks.
  - Treat inaccessible group IDs as `NOT_FOUND` for non-participant members
    (do not leak group existence). Actions on a visible group that fail
    permission return `FORBIDDEN`.

### Routes and navigation

Pages (all `export const instant = false`, call `await connection()` and
`requireMember()`):

- `/tools` (`app/tools/page.tsx`): AppHeader, "Tools" heading, description, and
  a card/link to `/tools/bill-splitter`.
- `/tools/bill-splitter` (`app/tools/bill-splitter/page.tsx`): AppHeader,
  heading, and client lobby to create a split group and list visible groups.
  Clicking a group opens `/tools/bill-splitter/[splitId]`. Create navigates to
  the new group's detail page.
- `/tools/bill-splitter/[splitId]` (`app/tools/bill-splitter/[splitId]/page.tsx`):
  validate uuid; load snapshot for user; redirect back to `/tools/bill-splitter`
  if invalid/inaccessible; render the client with the initial snapshot.
- Header (`app/app-header.tsx`): add `Tools` link to `/tools` after `Games` in
  the desktop nav. Mobile (`app/header-menu.tsx`): add `Tools` menu item after
  `Games`; map `/tools` prefix to current label `Tools`. Keep active styling
  consistent with the existing links.

### API routes

All under `app/api/bill-splitter/`, guarded by a shared helper mirroring
`app/api/codenames/rooms/guard.ts` (`401` signed out, `403` guest, shared error
mapping). JSON bodies reject malformed JSON with `400`.

- `GET /api/bill-splitter/members` → `{ members: BillSplitMember[] }`; all
  existing users with role `member` or `admin`, sorted by display name; no
  emails.
- `GET /api/bill-splitter/groups` → `{ groups: BillSplitSummary[] }`; members
  see groups they participate in; admins see all groups; newest first.
- `POST /api/bill-splitter/groups` body `{ name }` → `201 { group: { id, ... } }`;
  creator becomes owner and participant.
- `GET /api/bill-splitter/groups/[id]` → `{ snapshot: BillSplitSnapshot }`.
- `PATCH /api/bill-splitter/groups/[id]` body `{ name }` (owner/admin) →
  `{ snapshot }`.
- `DELETE /api/bill-splitter/groups/[id]` (owner/admin) → `{ ok: true }`.
- `POST /api/bill-splitter/groups/[id]/participants` body `{ userId }`
  (owner/admin) → `{ snapshot }`.
- `DELETE /api/bill-splitter/groups/[id]/participants/[userId]`
  (owner/admin) → `{ snapshot }`.
- `POST /api/bill-splitter/groups/[id]/entries` body
  `{ paidById, involvedUserIds, amountPence, note }` (participant/admin) →
  `201 { snapshot }`.
- `PATCH /api/bill-splitter/groups/[id]/entries/[entryId]` same body →
  `{ snapshot }`.
- `DELETE /api/bill-splitter/groups/[id]/entries/[entryId]` → `{ snapshot }`.
- Error responses use `{ error: string }` with status from the error code:
  `BAD_REQUEST` 400, `FORBIDDEN` 403, `NOT_FOUND` 404, `CONFLICT` 409, and
  unexpected errors 500 without leaking internals.

### Bill splitter UI behavior

Lobby (`app/tools/bill-splitter/bill-splitter-lobby.tsx`, client):

- Fetch `/api/bill-splitter/groups` on mount; show loading, empty, and error
  states styled like the Games lobby.
- Create form with group-name input and "Create split" button; disabled while
  busy; show server error in an alert; navigate to the new group on success.
- Group cards show name, participant count, entry count, owner badge where
  relevant, and link to the detail page.

Detail (`app/tools/bill-splitter/[splitId]/bill-split-client.tsx`, client):

- Header/back link to `/tools/bill-splitter`, group name, owner label.
- **Group management** (owner/admin only): inline rename control submits
  `PATCH` and updates the snapshot; delete control opens a confirmation dialog
  and on success navigates back to `/tools/bill-splitter`. Non-owner/non-admin
  viewers see no group management controls.
- **Participants**: list display names (`nickname ?? name`) with owner/admin
  add-participant picker (members not already in the group) and remove controls
  (not for owner; explanation/error if removal is blocked by entries).
- **Add addition** form: payer select (current participants, default viewer
  when they are a participant, otherwise first participant); involved checkbox
  group (default all participants, with "select all" affordance); amount input
  in GBP (text + decimal input mode); required note input; submit button.
  Client parses pounds to pence; server remains authoritative. All validation
  errors appear in an alert.
- **Additions** list: note, formatted amount, payer, involved names (and
  per-person share where useful), created/updated metadata; edit and delete
  actions only when `canModifyEntry` is true for the viewer. Edit opens an
  inline form prefilled with the entry values (same validation as add); save
  updates via `PATCH`; delete uses a confirmation dialog (following Manage
  delete dialog style) before `DELETE`. Successful mutations replace state with
  the returned snapshot.
- **Balances** section: every participant's net balance with clear labels
  (`owed £X` for positive, `owes £X` for negative, `settled up` for zero).
- **Settlement plan** section: list of suggested transfers in plain language
  ("Alice pays Bob £12.50"), or an "All settled up" empty state.
- Display snapshot viewer capabilities and hide/disable controls the viewer
  cannot use; server still enforces all permissions.
- No optimistic updates; disable buttons while requests are in flight and show
  errors without losing the current snapshot.

### Testing and verification

- Unit tests for money parsing/formatting (including 1/2 decimal places,
  invalid/zero/over-max, no float drift), even-split remainders (exact sums,
  deterministic order), balances (payer involved/not involved, edit/delete
  recomputation), settlement minimum-transfer cases (including cases where
  greedy is suboptimal, zero-sum partitions, all-settled, >20 fallback), and
  permission helpers.
- Store/schema tests following existing patterns (schema fields/FKs/indexes and
  store validation/authorization behavior with mocked DB as existing tests do).
- API route tests for auth guards (401/403), member vs admin visibility,
  create/add/edit/delete permissions, validation errors, participant add/remove
  restrictions, and snapshot responses.
- Client UI tests: lobby list/create/errors; detail rendering of additions,
  balances, settlements, permission-gated edit/delete, add/edit/delete flows,
  participant management, group rename/delete (including redirect after
  delete), and error states.
- Page guard tests for `/tools`, `/tools/bill-splitter`, and detail redirects.
- Update header tests for the new Tools link/menu item and label mapping.
- Verify with `pnpm db:generate` (commit generated migration), `pnpm lint`,
  `pnpm typecheck`, `pnpm test`, and `pnpm build`.

### Decisions left to the builder

- Exact component splitting, copy, responsive layout, and visual polish using
  existing theme tokens and patterns.
- Specific validation/error message wording beyond the stated rules.
- Exact ordering within entries/balances UI (use deterministic ordering for
  stable tests).
- Confirmation dialog markup details for destructive actions.

## Open calls to confirm

- Multiple named split groups with owners (not one shared global ledger).
- "Owner" in the edit/delete rule means the split group's owner (in addition to
  the entry creator/adder and site admins).
- Note is required (1–200 characters).
- Owner/admin can rename/delete groups and manage participants; removal is
  blocked for participants referenced by any entry or the owner.
- Admins can view and manage all split groups, including groups they are not a
  participant in.
- Settlement DP is exact up to 20 non-zero balances with a deterministic
  greedy fallback beyond that.
- Group rename/delete has UI on the detail page (owner/admin); deleting returns
  to the splitter lobby.
- Demoted participants keep historical rows/balances but lose access until
  re-promoted; user FKs use `ON DELETE RESTRICT` since there is no account
  deletion flow today.
