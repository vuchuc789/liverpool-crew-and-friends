# Authentication and Authorization Design

## Intent

The gallery is currently public, and only the owner can upload or delete media
using a shared admin password (`ADMIN_SECRET`). Now we want real accounts so
friends can access the site, upload and manage their own memories, and so the
owner can control who has access.

Why: the site is for a private group of friends, not anonymous visitors. Each
friend should have an identity, a role that controls what they can do, and the
ability to contribute memories. Access should be easy to approve (a role change)
without deleting accounts.

## Goals

- Authenticate with **Google** and **Facebook** OAuth through Better Auth,
  backed by the existing Postgres database and Drizzle ORM.
- Require login for the whole site. Every new account starts as **`guest`**
  and is blocked from the gallery and member APIs until an admin changes its
  role.
- Roles: `guest` (default, blocked), `member` (browse gallery, upload memories,
  delete own memories), `admin` (everything a member can do, plus delete any
  memory and manage user roles).
- Bootstrap an immutable admin from the `ADMIN_EMAIL` environment variable.
- Add an admin-only screen for changing user roles; only the env-assigned admin
  is immutable.
- Track media ownership (`media.ownerId`) so members can delete only their own
  uploads while admins can delete all.
- Remove the old shared-secret login (`ADMIN_SECRET` cookie/routes).
- Keep existing public Vercel Blob URLs unchanged.

## Non-goals

- Private media storage, signed URLs, or proxying media through the app.
- Password / email magic-link login, account linking UI, or profile editing.
- User deletion, invite emails, or bulk role management.
- Multiple environment-assigned admins.
- Role change audit history.
- Per-member visibility rules — all members see the full gallery.

## Anti-goals

- Trusting a client-supplied `ownerId` or role when mutating data.
- Relying only on hiding UI controls for authorization; every page and API
  mutation must enforce role and ownership server-side.
- Allowing the `ADMIN_EMAIL` account to be demoted, deleted, or locked out via
  the app or admin role UI.
- Exposing OAuth client secrets or Better Auth secrets to the browser.

## Constraints

- Next.js 16.5.3 App Router, React 19.3.1, Tailwind CSS 4, TypeScript, Node 26,
  pnpm 12.31.0, Drizzle ORM + `pg` against Postgres (Neon in production), and
  Vercel deployment via GitHub Actions.
- `cacheComponents: true` is enabled; authenticated pages read cookies/session
  at request time, so they must be dynamic (use `Suspense` / `connection()` as
  needed so builds do not try to run authenticated requests).
- Public Vercel Blob store stays as-is; direct Blob URLs remain publicly
  readable if someone has the URL (accepted for now).
- Vercel runtime environment variables are source of truth for production;
  GitHub Actions only needs the existing deploy secrets plus migrations.
- Better Auth generates/configures its own auth tables (`users`, `sessions`,
  `accounts`, `verification`); exact column definitions follow the Better Auth
  Drizzle schema.

## Approaches considered

1. **Better Auth + Drizzle adapter (chosen).** First-class TypeScript/Next.js
   support, built-in Google and Facebook social providers, database sessions in
   our existing Postgres, and custom user fields (`role`) on the Drizzle schema.
   Role checks read the database, so role changes take effect on the user's next
   request. No extra vendor or per-user cost.
2. **Auth.js / NextAuth + Drizzle adapter.** Mature OAuth library with a similar
   database model, but its current App Router integration is rougher on Next 16
   and we would still write all role/ownership logic ourselves. Rejected for
   more wiring with no benefit.
3. **Managed auth (Clerk / Auth0 / Supabase Auth).** Fastest login UI and OAuth
   wiring, but adds another account/vendor and requires syncing roles with our
   Neon data. Overkill for a friends-only gallery. Rejected.

## Design

### Roles and identity

- `users.role`: text/enum with values `guest`, `member`, `admin`; default
  `guest`.
- New accounts created by Google/Facebook login start as `guest`.
- `ADMIN_EMAIL` (trimmed, case-insensitive email match) identifies the
  protected admin:
  - On first login (and whenever role is evaluated), an account whose email
    matches `ADMIN_EMAIL` is treated as `admin`.
  - Its role is immutable: the admin users UI disables its control, and the
    role update API returns `403` for attempts to change it.
  - The protected admin cannot be deleted (no delete-user feature exists in
    this milestone; the API refuses role changes on that account).
  - If `ADMIN_EMAIL` is unset, empty, or invalid, the app still runs and there
    is simply no protected/env-assigned admin: no one is auto-promoted, no
    account is marked protected, and roles must be assigned via the database
    (e.g. `UPDATE users SET role = 'admin' ...`) until the variable is set.
    Configuration validation does not block builds or deploy.
- All other users, including other admins, may have their role changed by any
  admin. Changing a user to `guest` immediately blocks them on their next
  request; their existing memories stay owned by them and admins can delete
  those memories.

### Auth configuration and sessions

- Better Auth configured with Google and Facebook social providers and the
  Drizzle adapter; no email/password provider.
- Account linking is enabled for the trusted Google and Facebook providers so
  signing in with either provider using the same verified email resolves to one
  user account rather than creating duplicate guest accounts. If a provider
  does not supply a verified email, Better Auth may still create a separate
  account; admins can promote both or the user can keep using one provider.
- Database sessions are stored in Postgres so role changes are reflected
  promptly (role is read from the user row, not embedded as a stale JWT claim).
- Better Auth route handler at `/api/auth/[...all]`.
- Server helpers wrap session lookup: get current user, require signed-in user,
  require member/admin, require admin, and identify the protected admin.
- Session user exposes `id`, `email`, `name`, `image`, and `role`.

### Pages and navigation

- `/login` — signed-out login page with **Continue with Google** and
  **Continue with Facebook** buttons. Signed-in users are redirected based on
  role (`admin`/`member` → `/`, `guest` → `/pending`). OAuth errors show a
  simple message.
- `/pending` — guest blocked screen showing the signed-in email, a message like
  "Your account is waiting for access. Contact the admin to be added as a
  member.", and a sign-out button. Members/admins are redirected away.
- `/` — gallery. Signed-out → `/login`; guest → `/pending`; member/admin see the
  existing gallery UI.
- `/manage` — replaces `/admin` for managing memories; accessible to members
  and admins:
  - Both can upload through the existing upload form.
  - Members see only their own uploads in the list and can delete those.
  - Admins see all uploads and can delete any.
  - Admins also see a link to `/admin/users`.
  - `/admin` redirects to `/manage` for bookmarks.
- `/admin/users` — admin-only role management screen:
  - Lists accounts with name, email, role, and created date.
  - Each non-protected user has a role selector (`guest` / `member` / `admin`)
    and save action; successful updates reflect immediately.
  - The protected `ADMIN_EMAIL` row is visibly locked/immutable.
  - Non-admins are redirected/blocked.
- Header for authenticated users shows their name/email and a **Sign out**
  action; member/admin see the "Add a memory" link to `/manage`; admins also see
  a **Users** link to `/admin/users`. Signed-out users only see the brand/login
  entry point.

### Authorization rules

- Signed-out requests:
  - Pages redirect to `/login`.
  - Mutating/member APIs return `401`.
- `guest`:
  - Can only access `/login`, `/pending`, sign-out, and their own session.
  - `/`, `/manage`, `/admin/users`, and media/upload APIs return redirect or
    `403` (mutating APIs never touch storage/database).
- `member`:
  - Can read/upload media and sees the full gallery.
  - Can delete only media whose `ownerId` equals their user id.
  - The gallery page reads all media through the server `listMedia()`;
    `GET /api/media` is always the management-list endpoint (members: own
    items; admins: all items).
- `admin`:
  - Can do everything a member can, delete any media, and list/update user
    roles.
- Legacy media rows with `ownerId = null` (all media uploaded before this
  change): only admins can delete them; members can still view them. They are
  not automatically assigned to an owner.

### API surface

- `GET/POST /api/auth/[...all]` — Better Auth handler.
- `GET /api/media` — member/admin only; returns media for the management list
  (member: own items; admin: all items). Signed-out `401`, guest `403`.
- `POST /api/media` — member/admin only; validates metadata as today and sets
  `ownerId` from the authenticated user, ignoring any client `ownerId`.
- `POST /api/upload` — Blob client-upload token route; member/admin only.
- `DELETE /api/media/[id]` — member/admin only; loads the row and allows admin
  (including protected admin) or `row.ownerId === session.user.id`; otherwise
  `403`. Existing Blob deletion ordering/failure behavior remains (Blob delete
  failure keeps the DB row).
- `GET /api/admin/users` — admin only; returns users with id, name, email,
  role, createdAt, and `protected` flag.
- `PATCH /api/admin/users/[id]` — admin only; body `{ role: "guest" | "member" |
  "admin" }`; validates role, returns `404` for unknown user, `403` for the
  protected admin, updates the role, and returns the updated user summary.
- Old `/api/admin/login`, `/api/admin/logout`, `/api/admin/session`, and the
  `ADMIN_SECRET` HMAC cookie implementation are removed.

### Data model changes

- Add Better Auth tables using the adapter's Postgres/Drizzle schema:
  users, sessions, accounts, verification (exact columns per Better Auth).
- `users.role` additional field, default `guest`, with allowed values
  `guest | member | admin`.
- `media.ownerId` nullable FK referencing the user id (type matches Better
  Auth's user id type); index for ownership lookups.
- Existing `media` rows keep `ownerId = null`.
- One Drizzle migration for the schema changes.

### Environment configuration

Add/update in Vercel Project Settings and local `.env.local`:

- `BETTER_AUTH_SECRET` — long random secret for session signing.
- `BETTER_AUTH_URL` — `http://localhost:3000` locally; production site URL.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
- `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET`.
- `ADMIN_EMAIL` — email of the immutable bootstrap admin.
- Remove `ADMIN_SECRET`.

OAuth redirect URIs:

- Google: `http://localhost:3000/api/auth/callback/google` and
  `https://<production-domain>/api/auth/callback/google`.
- Facebook: `http://localhost:3000/api/auth/callback/facebook` and
  `https://<production-domain>/api/auth/callback/facebook`.

`.env.example` and README are updated with these variables and provider setup
steps (Google Cloud OAuth client, Meta for Developers Facebook Login app).

## Calls made by the builder

- Use `/manage` for member/admin uploads and `/admin/users` for role management;
  `/admin` redirects to `/manage`.
- Store roles as text/enum values `guest`, `member`, `admin`; default `guest`.
- Determine the protected admin by case-insensitive match with `ADMIN_EMAIL` on
  every authorization check, not just at signup, so direct DB edits cannot
  accidentally lock out the env-assigned admin.
- Allow any admin to change roles for all non-protected users, including
  promoting another admin or demoting themselves; the protected admin remains.
- Missing/invalid `ADMIN_EMAIL` disables env-admin bootstrapping and protected
  status without failing builds or requests.
- `/api/media` is always the scoped management-list endpoint; the gallery page
  keeps using server-side `listMedia()` for all media.
- Enable Better Auth account linking for Google and Facebook as trusted
  providers so the same verified email maps to one account.
- Existing media is ownerless (`ownerId = null`) and deletable only by admins.
- Do not add user deletion or role history in this milestone.
- Use Better Auth database sessions rather than JWT sessions.
- Keep public Blob URLs unchanged for now.

## What is left to the builder

- Exact Better Auth config, Drizzle schema for auth tables, and migration SQL.
- Server helpers for session/role guards and protected-admin detection.
- Login, pending, manage, and admin users UI with the four themes/handwritten
  styling.
- API route updates and ownership enforcement; removal of old secret auth.
- Tests covering guest blocking, member ownership deletion, admin override,
  protected admin immutability, role validation, and user role UI.
- README/provider setup documentation and manual OAuth verification with real
  Google/Facebook app credentials.
