# Authn/Authz Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Google/Facebook login with Better Auth, guest/member/admin roles, media ownership, member upload/delete-own, admin delete-all, and an admin role-management screen.

**Architecture:** Better Auth + Drizzle stores OAuth users, accounts, and database sessions in the existing Postgres database. A new `guest` role is the default, `member` unlocks gallery/upload/delete-own, and `admin` can delete all media and manage roles except the immutable `ADMIN_EMAIL` account. Server-side guards protect every page and mutation; old shared-secret admin auth is removed.

**Tech Stack:** Next.js 16.5.3, React 19.3.1, Tailwind CSS 4, TypeScript, Node 26, pnpm 12.31.0, Better Auth 1.7.x, `@better-auth/drizzle-adapter`, Drizzle ORM + `pg`/Postgres, Vercel Blob, Zod, Vitest + React Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-31-auth-design.md`

## Global Constraints

- Keep Next.js 16.5.3, React 19.3.1, Tailwind CSS 4, Node 26, pnpm 12.31.0, and strict TypeScript.
- Authenticate with Google and Facebook OAuth through Better Auth + Drizzle adapter; no email/password or magic-link login.
- Roles are exactly `guest`, `member`, `admin`; new accounts default to `guest`.
- Signed-out users redirect to `/login` on pages and get `401` from member/mutation APIs; `guest` is blocked (`/pending` on pages, `403` on member APIs) and never reaches storage/database mutations.
- Members can view the full gallery, upload memories, and delete only their own (`media.ownerId === session user id`); admins can delete all media and manage roles.
- Legacy media rows with `ownerId = null` are viewable by all members but deletable only by admins.
- `ADMIN_EMAIL` (trimmed, case-insensitive) identifies the immutable protected admin; if unset/empty/invalid, the app runs with no protected/env admin, no account auto-promoted, and builds/deploys are not blocked.
- Protected admin is always treated as `admin` when roles are evaluated and can never have its role changed via UI/API (`403`).
- Any admin may change any non-protected user's role, including other admins and themselves; no user deletion in this milestone.
- `GET /api/media` is always the scoped management-list endpoint (member: own items; admin: all items). The gallery page uses server-side `listMedia()` for all media.
- `POST /api/media` sets `ownerId` from the session and ignores any client-supplied owner; `/api/upload` requires member/admin.
- Enable Better Auth account linking with `google` and `facebook` as trusted providers.
- Use Better Auth database sessions (no cookie cache/JWT role claims); role changes take effect on the next request.
- Public Vercel Blob URLs remain unchanged; do not proxy media or change Blob access.
- Env vars: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET`, `ADMIN_EMAIL`; remove `ADMIN_SECRET`. Never expose secrets to the browser.
- `cacheComponents: true` is enabled; authenticated Server Components read request-time session data inside `<Suspense>` (call `await connection()` first) so builds do not execute auth/DB requests.
- Routes: `/login`, `/pending`, `/manage` (member/admin management), `/admin/users` (admin role screen), `/admin` redirects to `/manage`.

## Review Focus

1. **`ADMIN_EMAIL` missing/empty/invalid**: app/build must not fail and no account becomes protected; when set, matching email is always admin regardless of stored role.
2. **Same email signs in via Google and Facebook**: Better Auth account linking is enabled with both providers trusted; config test asserts `account.accountLinking.enabled` and `trustedProviders` include `google`/`facebook`.
3. **Guest hits protected page/API directly** (`/`, `/manage`, `/admin/users`, POST/DELETE APIs): redirect/`403`, and no DB/Blob mutation runs.
4. **Member tries to delete another member's or legacy ownerless media**: `403` and neither Blob nor DB row is touched; admin can delete either.
5. **Admin tries to change the protected admin's role** (or malformed role/missing user): protected target returns `403` even for another admin and UI locks the row; malformed role is `400`, missing user is `404`.

---

## File Structure

- `lib/roles.ts` — `Role`/`ROLES`, role validation, email normalization, `ADMIN_EMAIL` parsing, protected-admin detection, effective role calculation.
- `db/auth-schema.ts` — Better Auth Drizzle tables (`user` → `users`, `session` → `sessions`, `account` → `accounts`, `verification` → `verification`).
- `db/schema.ts` — existing `media` table plus nullable `ownerId` FK to user and re-exports of Better Auth tables.
- `lib/auth-server.ts` — lazy cached Better Auth server instance (`getAuth()`), social providers, account linking, additional role field, protected-admin creation hook, `nextCookies()`.
- `lib/authz.ts` — session lookup from request/headers, `SessionUser`, `requireUser`/`requireMember`/`requireAdmin`.
- `lib/auth-client.ts` — Better Auth React client (`authClient`).
- `app/api/auth/[...all]/route.ts` — Better Auth handler.
- `app/login/page.tsx`, `app/login/login-buttons.tsx` — login screen.
- `app/pending/page.tsx`, `app/sign-out-button.tsx` — guest blocked screen and sign-out.
- `app/app-header.tsx` — shared authenticated header.
- `lib/user-store.ts` — user listing/mapping/role update queries.
- `app/api/admin/users/route.ts`, `app/api/admin/users/[id]/route.ts` — admin user role APIs.
- `app/admin/users/page.tsx`, `app/admin/users/users-client.tsx` — admin role management UI.
- `lib/media-store.ts`, `app/api/media/route.ts`, `app/api/media/[id]/route.ts`, `app/api/upload/route.ts` — ownership and authz changes.
- `app/manage/page.tsx`, `app/manage/manage-client.tsx`, `app/manage/capture-video-poster.ts` — member/admin management page (adapted from old admin page/client).
- `app/admin/page.tsx` — redirect to `/manage`.
- `app/page.tsx` — gallery guarded by session/role and using the shared header.
- `.env.example`, `README.md` — new env/OAuth/provider documentation; remove `ADMIN_SECRET`.
- Remove in Task 8: `lib/auth.ts` (old HMAC), `app/api/admin/{login,logout,session}`, old auth/admin tests.

---

### Task 1: Better Auth schema, roles helpers, and lazy server instance

**Files:**
- Create: `db/auth-schema.ts`
- Modify: `db/schema.ts`
- Create: `lib/roles.ts`
- Create: `lib/auth-server.ts`
- Test: `tests/roles.test.ts`
- Test: `tests/auth-schema.test.ts`
- Test: `tests/auth-server.test.ts`
- Test: modify `tests/media-store.test.ts`
- Modify: `package.json`, `pnpm-lock.yaml`, `drizzle/` (generated migration)

**Interfaces:**
- Consumes: `getDb()` from `@/db`, existing `db/schema.ts`.
- Produces:
  - `const ROLES = ["guest", "member", "admin"] as const`; `type Role = (typeof ROLES)[number]`
  - `isRole(value: unknown): value is Role`
  - `normalizeEmail(email: string): string`
  - `getAdminEmail(): string | null` (trim/lowercase; returns null when unset/empty/invalid)
  - `isProtectedAdminEmail(email: string | null | undefined, adminEmail?: string | null): boolean`
  - `effectiveRole(user: { email: string; role: string }): Role` (protected email → `admin`; valid role → role; otherwise `guest`)
  - Drizzle exports: `user`, `session`, `account`, `verification` from `@/db/schema` (DB table names: `users`, `sessions`, `accounts`, `verification`)
  - `getAuth(): Auth` lazy singleton from `@/lib/auth-server`; `type Auth = ReturnType<typeof getAuth>`

- [ ] **Step 1: Install Better Auth packages**

Run: `pnpm add better-auth @better-auth/drizzle-adapter`

- [ ] **Step 2: Write failing role, schema, and auth config tests**

Create `tests/roles.test.ts` covering:
- `ROLES` equals `["guest", "member", "admin"]`; `isRole` accepts those three and rejects `"owner"`, `null`, `""`.
- `normalizeEmail("  Foo@Example.COM ")` → `"foo@example.com"`.
- With `vi.stubEnv("ADMIN_EMAIL", "  Admin@Example.com ")`, `getAdminEmail()` → `"admin@example.com"`, and `isProtectedAdminEmail("ADMIN@example.com")` is true; unset/empty/`"not-an-email"` returns `null` and false.
- `effectiveRole({ email: "admin@example.com", role: "guest" })` → `"admin"` when `ADMIN_EMAIL=admin@example.com`; `effectiveRole({ email: "x@y.com", role: "member" })` → `"member"`; invalid stored role → `"guest"`.

Create `tests/auth-schema.test.ts`:
- `Object.keys(getTableColumns(user)).sort()` includes `createdAt`, `email`, `emailVerified`, `id`, `image`, `name`, `role`, `updatedAt`.
- `user.role` default is `"guest"` and not-null (inspect column config or `getTableColumns` column default/notNull).
- `Object.keys(getTableColumns(session)).sort()` equals `["createdAt","expiresAt","id","ipAddress","token","updatedAt","userAgent","userId"]`.
- `Object.keys(getTableColumns(account)).sort()` includes the Better Auth account fields (`accessToken`, `accountId`, `createdAt`, `id`, `idToken`, `providerId`, `refreshToken`, `scope`, `updatedAt`, `userId`).
- `Object.keys(getTableColumns(verification)).sort()` equals `["createdAt","expiresAt","identifier","id","updatedAt","value"]`.
- `media` has `ownerId` column (`Object.keys(getTableColumns(media))` includes `ownerId`).

Update `tests/media-store.test.ts`: add `ownerId: null` to `baseRow` and add `"ownerId"` to the expected sorted column list.

Create `tests/auth-server.test.ts` (stub env with `DATABASE_URL=postgresql://user:pass@localhost:5432/test`, `BETTER_AUTH_SECRET="x".repeat(40)`, `BETTER_AUTH_URL="http://localhost:3000"`, Google/Facebook IDs/secrets):
- `getAuth()` returns the same instance on repeated calls (lazy singleton).
- `auth.options.socialProviders` has `google` and `facebook`.
- `auth.options.account?.accountLinking?.enabled` is true and `trustedProviders` contains `"google"` and `"facebook"`.
- `auth.options.emailAndPassword?.enabled` is `false`.
- `auth.options.user?.additionalFields?.role` has `input: false` and `defaultValue: "guest"`.

- [ ] **Step 3: Run tests and verify they fail**

Run: `pnpm test -- tests/roles.test.ts tests/auth-schema.test.ts tests/auth-server.test.ts`
Expected: FAIL because the new modules/exports do not exist.

- [ ] **Step 4: Implement schema, roles, and Better Auth server config**

- `db/auth-schema.ts`: define `user` (`pgTable("users", ...)`) with text id pk, name/email text not null (email unique), `emailVerified` boolean default false not null, image text, role text default `"guest"` not null, `createdAt`/`updatedAt` timestamptz defaultNow not null; `session` (`pgTable("sessions")`) with text id pk, `expiresAt` timestamp notNull, `token` text notNull unique, timestamps, nullable `ipAddress`/`userAgent`, `userId` text notNull FK `user.id` cascade; `account` (`pgTable("accounts")`) with Better Auth fields (`id`, `accountId`, `providerId`, `userId` FK, `accessToken`, `refreshToken`, `idToken`, `accessTokenExpiresAt`, `refreshTokenExpiresAt`, `scope`, `password`, timestamps); `verification` (`pgTable("verification")`) with `id`, `identifier`, `value`, `expiresAt`, timestamps.
- `db/schema.ts`: import `user` from `./auth-schema`, add `ownerId: text("owner_id").references(() => user.id, { onDelete: "set null" })` to `media`, add index `media_owner_id_idx` on `ownerId`, and re-export `user`, `session`, `account`, `verification`.
- `lib/roles.ts`: implement the interfaces above. Email validity regex `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`.
- `lib/auth-server.ts`: lazy cached `getAuth()` creating `betterAuth({ secret: process.env.BETTER_AUTH_SECRET, baseURL: process.env.BETTER_AUTH_URL, database: drizzleAdapter(getDb(), { provider: "pg", schema }), emailAndPassword: { enabled: false }, socialProviders: { google: { clientId: process.env.GOOGLE_CLIENT_ID ?? "", clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "" }, facebook: { clientId: process.env.FACEBOOK_CLIENT_ID ?? "", clientSecret: process.env.FACEBOOK_CLIENT_SECRET ?? "" } }, account: { accountLinking: { enabled: true, trustedProviders: ["google", "facebook"] } }, user: { additionalFields: { role: { type: ["guest", "member", "admin"], required: false, defaultValue: "guest", input: false } } }, databaseHooks: { user: { create: { before: async (newUser) => ({ data: { ...newUser, role: isProtectedAdminEmail(newUser.email) ? "admin" : "guest" } }) } } }, plugins: [nextCookies()] })`. Import `* as schema from "@/db/schema"`; do not call `getDb()` or read env at module import time.

- [ ] **Step 5: Generate and apply the migration locally**

Run: `pnpm db:generate && pnpm db:migrate`
Expected: new migration creates auth tables and adds nullable `media.owner_id`; local Postgres migration succeeds.

- [ ] **Step 6: Run tests/typecheck and verify they pass**

Run: `pnpm test -- tests/roles.test.ts tests/auth-schema.test.ts tests/auth-server.test.ts tests/media-store.test.ts && pnpm typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add package.json pnpm-lock.yaml db/auth-schema.ts db/schema.ts drizzle lib/roles.ts lib/auth-server.ts tests/roles.test.ts tests/auth-schema.test.ts tests/auth-server.test.ts tests/media-store.test.ts
git commit -m "add Better Auth schema and role configuration"
```

---

### Task 2: Server authorization helpers

**Files:**
- Create: `lib/authz.ts`
- Test: `tests/authz.test.ts`

**Interfaces:**
- Consumes: `getAuth` from `@/lib/auth-server`; `Role`, `effectiveRole`, `isRole`, `isProtectedAdminEmail` from `@/lib/roles`; `headers` from `next/headers`; `redirect` from `next/navigation`.
- Produces:
  - `type SessionUser = { id: string; email: string; name: string; image: string | null; role: Role }`
  - `toSessionUser(session: { user: { id: string; email: string; name: string; image?: string | null; role?: string | null } } | null | undefined): SessionUser | null`
  - `getRequestUser(request: Request): Promise<SessionUser | null>`
  - `getSessionUser(): Promise<SessionUser | null>`
  - `requireUser(): Promise<SessionUser>` (no session → `redirect("/login")`)
  - `requireMember(): Promise<SessionUser>` (no session → `/login`; `guest` → `/pending`)
  - `requireAdmin(): Promise<SessionUser>` (no session → `/login`; `guest` → `/pending`; `member` → `/`)

- [ ] **Step 1: Write failing authz tests**

Create `tests/authz.test.ts` mocking `@/lib/auth-server` (`getAuth` returning `{ api: { getSession: vi.fn() } }`) and `next/navigation` (`redirect` throws an error with message `REDIRECT:<path>`):
- `toSessionUser(null)` → `null`; `toSessionUser({ user: { id:"u1", email:"A@B.com", name:"A" } })` → `{ id:"u1", email:"a@b.com", name:"A", image:null, role:"guest" }`; with `ADMIN_EMAIL=A@B.com` and stored role `guest` → role `admin`.
- `getRequestUser(new Request("http://x", { headers: { cookie: "x=y" } }))` passes `request.headers` to `getSession` and maps the returned session; no session → null.
- `requireUser` redirects `/login` when `getSessionUser` returns null; `requireMember` redirects `/login` for null and `/pending` for guest, returns member/admin; `requireAdmin` redirects `/login` for null, `/pending` for guest, `/` for member, returns admin.

- [ ] **Step 2: Run test and verify it fails**

Run: `pnpm test -- tests/authz.test.ts`
Expected: FAIL because `@/lib/authz` does not exist.

- [ ] **Step 3: Implement `lib/authz.ts`**

`getSessionUser()` calls `getAuth().api.getSession({ headers: await headers() })`; `getRequestUser(request)` calls `getAuth().api.getSession({ headers: request.headers })`; both map via `toSessionUser`. `toSessionUser` normalizes email with `normalizeEmail` and computes `role: effectiveRole({ email, role: raw.role ?? "guest" })`. `require*` helpers resolve `getSessionUser()` and call `redirect(...)` as specified.

- [ ] **Step 4: Run test and verify it passes**

Run: `pnpm test -- tests/authz.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/authz.ts tests/authz.test.ts
git commit -m "add server authorization helpers"
```

---

### Task 3: Login, pending, sign-out, and Better Auth route handler

**Files:**
- Create: `lib/auth-client.ts`
- Create: `app/api/auth/[...all]/route.ts`
- Create: `app/login/login-buttons.tsx`
- Create: `app/login/page.tsx`
- Create: `app/sign-out-button.tsx`
- Create: `app/pending/page.tsx`
- Test: `tests/auth-route.test.ts`
- Test: `tests/login-buttons.test.tsx`
- Test: `tests/sign-out-button.test.tsx`
- Test: `tests/pending-page.test.tsx`

**Interfaces:**
- Consumes: `getAuth` from `@/lib/auth-server`; `getSessionUser`, `requireUser` from `@/lib/authz`.
- Produces:
  - `authClient` from `@/lib/auth-client` (`createAuthClient()` from `better-auth/react`)
  - `GET`/`POST` auth handler route
  - `LoginButtons(): JSX.Element`, `SignOutButton(): JSX.Element`

- [ ] **Step 1: Write failing tests**

`tests/auth-route.test.ts`: mock `@/lib/auth-server` `getAuth` with `handler: vi.fn(async () => new Response("ok"))`; call route `GET` and `POST` with a `Request`; assert both return response and call handler with the request.

`tests/login-buttons.test.tsx` (jsdom): mock `@/lib/auth-client` `authClient.signIn.social: vi.fn()`; render `<LoginButtons />`; clicking "Continue with Google" calls `signIn.social({ provider: "google", callbackURL: "/" })`; clicking "Continue with Facebook" calls provider `"facebook"`; rejected sign-in shows an error message.

`tests/sign-out-button.test.tsx` (jsdom): mock `@/lib/auth-client` `authClient.signOut: vi.fn().mockResolvedValue({})` and `next/navigation` `useRouter`; click "Sign out" calls `authClient.signOut`, `router.push("/login")`, and `router.refresh()`.

`tests/pending-page.test.tsx` (jsdom): mock `@/lib/authz` `requireUser` returning a guest, `next/navigation` `redirect`, and `@/app/sign-out-button`; render `await PendingPage()` and assert the email and "Contact the admin to be added as a member." message appear. When `requireUser` returns a member, `redirect("/")` is called.

- [ ] **Step 2: Run tests and verify they fail**

Run: `pnpm test -- tests/auth-route.test.ts tests/login-buttons.test.tsx tests/sign-out-button.test.tsx tests/pending-page.test.tsx`
Expected: FAIL because modules/pages do not exist.

- [ ] **Step 3: Implement auth client, route, login/pending pages, and sign-out**

- `lib/auth-client.ts`: `import { createAuthClient } from "better-auth/react"; export const authClient = createAuthClient();`
- `app/api/auth/[...all]/route.ts`: `export async function GET(request: Request) { return getAuth().handler(request); }` and same `POST`.
- `app/login/login-buttons.tsx`: client component with two buttons ("Continue with Google", "Continue with Facebook"); calls `authClient.signIn.social({ provider, callbackURL: "/" })`; disables while pending and shows error "Unable to sign in. Please try again." on failure.
- `app/login/page.tsx`: async server component; `const user = await getSessionUser(); if (user) redirect(user.role === "guest" ? "/pending" : "/");` render themed login card with heading "Sign in", short copy, and `<LoginButtons />`.
- `app/sign-out-button.tsx`: client component; button "Sign out"; `await authClient.signOut(); router.push("/login"); router.refresh();` (still navigate on signOut error).
- `app/pending/page.tsx`: async server component; `const user = await requireUser(); if (user.role !== "guest") redirect("/");` render themed blocked card showing `user.email`, the message "Your account is waiting for access. Contact the admin to be added as a member.", and `<SignOutButton />`.

- [ ] **Step 4: Run tests and verify they pass**

Run: `pnpm test -- tests/auth-route.test.ts tests/login-buttons.test.tsx tests/sign-out-button.test.tsx tests/pending-page.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/auth-client.ts app/api/auth app/login app/pending app/sign-out-button.tsx tests/auth-route.test.ts tests/login-buttons.test.tsx tests/sign-out-button.test.tsx tests/pending-page.test.tsx
git commit -m "add login, pending, and auth routes"
```

---

### Task 4: Media ownership and authz in media/upload APIs

**Files:**
- Modify: `lib/media-store.ts`
- Modify: `app/api/media/route.ts`
- Modify: `app/api/media/[id]/route.ts`
- Modify: `app/api/upload/route.ts`
- Test: modify `tests/media-routes.test.ts`
- Test: modify `tests/upload-route.test.ts`

**Interfaces:**
- Consumes: `getRequestUser` from `@/lib/authz`; `Role`/`SessionUser`.
- Produces:
  - `createMedia(input: CreateMediaInput, ownerId: string): Promise<GalleryMedia>`
  - `listMediaByOwner(ownerId: string): Promise<GalleryMedia[]>`
  - `findMediaForDeletion(id: string): Promise<{ id: string; pathname: string; posterPathname: string | null; ownerId: string | null } | null>`
  - `GET /api/media` — 401 no session; 403 guest; member → own items; admin → all items; `200 { items }`
  - `POST /api/media` — 401/403; member/admin create with `ownerId = user.id`; `201 { item }`
  - `DELETE /api/media/[id]` — 401/403; 404 missing; 403 if member and `record.ownerId !== user.id`; admin allowed; 204 on success
  - `POST /api/upload` — 401 no session; 403 guest; 200 token for member/admin

- [ ] **Step 1: Update failing API tests**

Modify `tests/media-routes.test.ts` to mock `getRequestUser` from `@/lib/authz` and `@/lib/media-store`:
- `GET /api/media` with no user → 401 and `listMedia`/`listMediaByOwner` not called; guest → 403; member → calls `listMediaByOwner("member-1")` and returns 200; admin → calls `listMedia()` and returns 200.
- `POST /api/media` with no user/guest → 401/403 and `createMedia` not called; member with valid body including client `ownerId: "spoofed"` → 201 and `createMedia` called with parsed data (no ownerId) and second argument `"member-1"`; invalid metadata still 400.
- `DELETE /api/media/[id]`: no user 401; guest 403; member deleting own (`ownerId: "member-1"`) calls `del` then `deleteMediaRow` and returns 204; member deleting another's (`ownerId: "other"`) or legacy (`ownerId: null`) returns 403 and calls neither `del` nor `deleteMediaRow`; admin deleting any returns 204; missing row 404; `del` failure returns 500 and keeps row.

Modify `tests/upload-route.test.ts`: replace old cookie mocks with `getRequestUser` mock; assert 401 without user, 403 for guest, and 200 with token options for member and admin.

- [ ] **Step 2: Run tests and verify they fail**

Run: `pnpm test -- tests/media-routes.test.ts tests/upload-route.test.ts`
Expected: FAIL because routes still use old auth and store signature.

- [ ] **Step 3: Implement store and route changes**

- `lib/media-store.ts`: add `ownerId` to `createMedia` insert; add `listMediaByOwner` with same ordering and `where(eq(media.ownerId, ownerId))`; include `ownerId` in `findMediaForDeletion` select; keep `toGalleryMedia` unchanged.
- `app/api/media/route.ts`: `GET(request: Request)` uses `getRequestUser(request)` → 401 null / 403 guest; admin `listMedia()`, member `listMediaByOwner(user.id)`. `POST` same guard; `createMedia(parsed.data, user.id)`.
- `app/api/media/[id]/route.ts`: guard via `getRequestUser`; after finding record, if `user.role !== "admin" && record.ownerId !== user.id` return 403 `{ error: "Forbidden" }`; keep Blob-delete failure handling.
- `app/api/upload/route.ts`: guard via `getRequestUser`; return 401 null, 403 guest; member/admin proceed.

- [ ] **Step 4: Run tests and verify they pass**

Run: `pnpm test -- tests/media-routes.test.ts tests/upload-route.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/media-store.ts app/api/media app/api/upload tests/media-routes.test.ts tests/upload-route.test.ts
git commit -m "enforce media ownership and authz in APIs"
```

---

### Task 5: Shared header and `/manage` page

**Files:**
- Create: `app/app-header.tsx`
- Modify/Move: `app/admin/admin-client.tsx` → `app/manage/manage-client.tsx`
- Move: `app/admin/capture-video-poster.ts` → `app/manage/capture-video-poster.ts`
- Create: `app/manage/page.tsx`
- Modify: `app/admin/page.tsx` → redirect to `/manage`
- Move/Rewrite: `tests/admin-client.test.tsx` → `tests/manage-client.test.tsx`
- Modify: `tests/capture-video-poster.test.ts`
- Create: `tests/app-header.test.tsx`

**Interfaces:**
- Consumes: `SessionUser`, `requireMember` from `@/lib/authz`; `Role`; `SignOutButton`, `ThemeSwitcher`.
- Produces:
  - `AppHeader({ user }: { user: SessionUser }): JSX.Element`
  - `ManageClient({ role }: { role: "member" | "admin" }): JSX.Element`
  - `ManagePage`: calls `requireMember()`, renders `AppHeader`, title, `<ManageClient role={user.role === "admin" ? "admin" : "member"} />`.

- [ ] **Step 1: Write failing header/manage tests**

Create `tests/app-header.test.tsx` (jsdom, mock `@/app/sign-out-button` and `@/app/theme-switcher` if needed):
- Member user sees "Add a memory" link `/manage` but not "Users" link `/admin/users`.
- Admin user sees both `/manage` and `/admin/users`.
- User name/email and Sign out button are shown.

Rewrite `tests/manage-client.test.tsx` from old `tests/admin-client.test.tsx`:
- Remove login/session/locked tests and `authClient` assumptions; render `<ManageClient role="member" />`.
- Keep/adapt upload batch test (mock `@/vercel/blob/client` upload) asserting `/api/upload`/upload called and `POST /api/media` payload; keep video poster/fractional duration test; keep legacy duplicate-upload/delete tests.
- Add: `role="admin"` shows Users link to `/admin/users`; `role="member"` does not.
- Update `tests/capture-video-poster.test.ts` import to `@/app/manage/capture-video-poster`.

- [ ] **Step 2: Run tests and verify they fail**

Run: `pnpm test -- tests/app-header.test.tsx tests/manage-client.test.tsx tests/capture-video-poster.test.ts`
Expected: FAIL because new paths/components do not exist.

- [ ] **Step 3: Implement shared header and manage page**

- `app/app-header.tsx`: server-compatible component (no `"use client"`) taking `user`; renders brand link `/`, nav links: Gallery `/`, Games (Soon), Add a memory `/manage` (member/admin), Users `/admin/users` (admin only), user name/email, `<ThemeSwitcher />`, `<SignOutButton />`. Keep the existing theme styling classes.
- Move `capture-video-poster.ts` to `app/manage/capture-video-poster.ts` unchanged.
- `app/manage/manage-client.tsx`: adapt old admin client:
  - Props `{ role: "member" | "admin" }`; remove session/secret/login/logout UI and `useEffect` session check; on mount `GET /api/media` and set items; keep upload form, progress, video capture, metadata POST, delete; if `role === "admin"` show a link "Manage users" → `/admin/users`.
- `app/manage/page.tsx`: async server component; `const user = await requireMember();` render `<AppHeader user={user} />` and `<ManageClient role={user.role === "admin" ? "admin" : "member"} />` in the existing themed layout/back link.
- `app/admin/page.tsx`: replace with `import { redirect } from "next/navigation"; export default function AdminPage() { redirect("/manage"); }`.

- [ ] **Step 4: Run tests and verify they pass**

Run: `pnpm test -- tests/app-header.test.tsx tests/manage-client.test.tsx tests/capture-video-poster.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/app-header.tsx app/manage app/admin/page.tsx tests/app-header.test.tsx tests/manage-client.test.tsx tests/capture-video-poster.test.ts
git rm app/admin/admin-client.tsx app/admin/capture-video-poster.ts tests/admin-client.test.tsx
git commit -m "move memory management to guarded manage page"
```

---

### Task 6: Gate the gallery page and use the shared header

**Files:**
- Modify: `app/page.tsx`

**Interfaces:**
- Consumes: `requireMember` from `@/lib/authz`; `AppHeader`; `listMedia` from `@/lib/media-store`.
- Produces: `/` requires member/admin; redirects signed-out to `/login` and guest to `/pending`; renders `AppHeader` with the authenticated user; "Add a memory" links to `/manage`.

- [ ] **Step 1: Implement guarded gallery page**

- Keep the static shell and `<Suspense>` fallback; inside the async dynamic component (`GalleryContent`) call `await connection()` then `const user = await requireMember();` then `const items = await listMedia();`.
- Render `<AppHeader user={user} />` from the dynamic component instead of the old inline header; keep hero/footer/gallery layout; change the hero "Add a memory" link to `/manage`.
- Remove the old inline Admin link/header.

- [ ] **Step 2: Verify build, tests, and typecheck**

Run: `pnpm test && pnpm typecheck && pnpm build`
Expected: PASS (no DB connection at build because auth/DB work is inside Suspense after `connection()`).

- [ ] **Step 3: Manual/dev check (if local DB running)**

Run `pnpm dev`, visit `/` signed out → redirected to `/login`; complete/verify page render once a member session exists (OAuth credentials or mocked/manual session); confirm guest goes to `/pending`.

- [ ] **Step 4: Commit**

```bash
git add app/page.tsx
git commit -m "guard gallery with member session and shared header"
```

---

### Task 7: Admin user role screen and APIs

**Files:**
- Create: `lib/user-store.ts`
- Create: `app/api/admin/users/route.ts`
- Create: `app/api/admin/users/[id]/route.ts`
- Create: `app/admin/users/page.tsx`
- Create: `app/admin/users/users-client.tsx`
- Test: `tests/user-store.test.ts`
- Test: `tests/admin-users-routes.test.ts`
- Test: `tests/users-client.test.tsx`

**Interfaces:**
- Consumes: `getDb`, `user` table from `@/db/schema`; `getAdminEmail`, `isRole`, `isProtectedAdminEmail`, `effectiveRole`, `Role` from `@/lib/roles`; `getRequestUser`, `requireAdmin` from `@/lib/authz`; `AppHeader`.
- Produces:
  - `type UserSummary = { id: string; name: string; email: string; role: Role; createdAt: string; protected: boolean }`
  - `toUserSummary(row: { id: string; name: string; email: string; role: string; createdAt: Date }): UserSummary`
  - `listUsers(): Promise<UserSummary[]>`
  - `findUserById(id: string): Promise<UserSummary | null>`
  - `updateUserRole(id: string, role: Role): Promise<UserSummary | null>`
  - `GET /api/admin/users` — 401 null, 403 non-admin, 200 `{ users }` for admin
  - `PATCH /api/admin/users/[id]` — 401/403; 400 invalid `{ role }`; 404 missing user; 403 protected target; 200 `{ user }`

- [ ] **Step 1: Write failing store, route, and UI tests**

`tests/user-store.test.ts`:
- `toUserSummary({ id:"u1", name:"Friend", email:"Friend@Example.com", role:"member", createdAt:new Date("2026-01-01T00:00:00.000Z") })` with `ADMIN_EMAIL` unset → `{ id:"u1", name:"Friend", email:"friend@example.com", role:"member", createdAt:"2026-01-01T00:00:00.000Z", protected:false }`.
- With `ADMIN_EMAIL="admin@example.com"` and stored role `guest`, `toUserSummary` for that email returns `role:"admin"`, `protected:true`; invalid stored role maps `guest`.

`tests/admin-users-routes.test.ts` (mock `getRequestUser` and `@/lib/user-store`, stub `ADMIN_EMAIL`):
- `GET`: no user 401; member 403; admin 200 `{ users }`.
- `PATCH`: no user 401; member 403; invalid body/role 400; missing id 404; protected target (`protected: true`) 403 and `updateUserRole` not called; admin updating non-protected user with `{ role: "member" }` calls `updateUserRole(id, "member")` and returns 200 `{ user }`; malformed JSON 400.

`tests/users-client.test.tsx` (jsdom, mock fetch):
- Fetches `/api/admin/users` and renders name/email/role.
- Protected row shows "Protected admin" and its select/save controls are disabled.
- Changing a non-protected user's select to `admin` and clicking Save sends `PATCH /api/admin/users/<id>` with `{ role: "admin" }` and updates the displayed role; server error shows alert.

- [ ] **Step 2: Run tests and verify they fail**

Run: `pnpm test -- tests/user-store.test.ts tests/admin-users-routes.test.ts tests/users-client.test.tsx`
Expected: FAIL because modules/routes/component do not exist.

- [ ] **Step 3: Implement user store, APIs, and admin UI**

- `lib/user-store.ts`: `toUserSummary` normalizes email via `normalizeEmail`, computes protected with `isProtectedAdminEmail(email)`, role via `effectiveRole`; `listUsers` selects from `user` ordered by `createdAt` desc; `findUserById` selects one by id; `updateUserRole` updates `role` returning mapped row or null if no row.
- `app/api/admin/users/route.ts`: `GET(request)` uses `getRequestUser(request)`; null → 401, `role !== "admin"` → 403; return `Response.json({ users: await listUsers() })`.
- `app/api/admin/users/[id]/route.ts`: `PATCH(request, { params })`; auth admin (401/403); parse JSON/validate `isRole(role)` → 400; await params id; `const target = await findUserById(id)`; null → 404; `target.protected` → 403; `const updated = await updateUserRole(id, role)`; return 200 `{ user: updated }`.
- `app/admin/users/page.tsx`: async server component; `const user = await requireAdmin();` render `<AppHeader user={user} />`, heading "Manage members", `<UsersClient />`, link back to `/manage`.
- `app/admin/users/users-client.tsx`: client component; fetch `/api/admin/users` on mount; render list/cards with name/email/role/created date; role `<select aria-label={`Role for ${user.email}`}>` options guest/member/admin; Save button per row disabled when protected or saving; protected shows "Protected admin" badge; `PATCH` updates state and shows errors.

- [ ] **Step 4: Run tests and verify they pass**

Run: `pnpm test -- tests/user-store.test.ts tests/admin-users-routes.test.ts tests/users-client.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/user-store.ts app/api/admin/users app/admin/users tests/user-store.test.ts tests/admin-users-routes.test.ts tests/users-client.test.tsx
git commit -m "add admin user role management"
```

---

### Task 8: Remove legacy secret auth and update docs/env

**Files:**
- Delete: `lib/auth.ts`
- Delete: `app/api/admin/login/route.ts`, `app/api/admin/logout/route.ts`, `app/api/admin/session/route.ts`
- Delete: `tests/auth.test.ts`, `tests/admin-routes.test.ts`
- Modify: `.env.example`
- Modify: `README.md`
- Modify if needed: `package.json`, `.github/workflows/ci.yml`, `.github/workflows/deploy.yml` (ensure Node 26 per spec)
- Test/verify: full suite.

**Interfaces:**
- Consumes: everything from Tasks 1–7.
- Produces: no `ADMIN_SECRET` or old HMAC cookie references remain; docs list new env/provider setup.

- [ ] **Step 1: Remove legacy auth files and stale tests**

Run:
```bash
git rm lib/auth.ts app/api/admin/login/route.ts app/api/admin/logout/route.ts app/api/admin/session/route.ts tests/auth.test.ts tests/admin-routes.test.ts
```
Grep to confirm no references to `ADMIN_SECRET`, `ADMIN_COOKIE_NAME`, `isAdminRequest`, `verifyAdminSecret`, or `/api/admin/login` remain in app/lib/tests/README (except historical docs if ignored).

- [ ] **Step 2: Update `.env.example` and README**

`.env.example`:
```env
BLOB_READ_WRITE_TOKEN=vercel_blob_rw_replace_me
# Local Postgres from docker-compose.yml
DATABASE_URL=postgresql://liverpool:liverpool@localhost:5432/liverpool_crew
# Production Neon Postgres, e.g.:
# DATABASE_URL=postgresql://user:password@host/db?sslmode=require
BETTER_AUTH_SECRET=generate-a-long-random-string
BETTER_AUTH_URL=http://localhost:3000
GOOGLE_CLIENT_ID=replace-me
GOOGLE_CLIENT_SECRET=replace-me
FACEBOOK_CLIENT_ID=replace-me
FACEBOOK_CLIENT_SECRET=replace-me
ADMIN_EMAIL=you@example.com
```
README updates: auth overview (Google/Facebook, roles guest/member/admin, `/login`, `/pending`, `/manage`, `/admin/users`), env vars, Google Cloud OAuth client + Meta for Developers Facebook Login setup with redirect URIs `http://localhost:3000/api/auth/callback/{google,facebook}` and production equivalents, `ADMIN_EMAIL` immutability/missing behavior, SQL to manually promote roles when needed (`UPDATE users SET role = 'member' WHERE email = '...';`), remove `ADMIN_SECRET` steps/rotation notes, update Vercel env and GitHub Actions notes, ensure requirements say Node 26 if baseline still says 22.

- [ ] **Step 3: Full verification**

Run:
```bash
pnpm lint
pnpm test
pnpm typecheck
pnpm build
```
Expected: all pass. Also run `pnpm db:migrate` against local Postgres and confirm `users`, `sessions`, `accounts`, `verification`, `media.owner_id` exist; run a focused check that `/login` renders and API guards return 401/403 via tests. Manual OAuth with real Google/Facebook credentials is left to the owner (document results in report).

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "remove legacy secret auth and document OAuth setup"
```

---

## Self-review notes

- Spec coverage: Better Auth + Google/Facebook (Task 1/3), roles & guest default (Task 1/2), pending screen (Task 3), member/admin media ownership and APIs (Task 4), `/manage` and header (Task 5), gallery gate (Task 6), admin immutable-protected user role screen/APIs (Task 7), old secret removal + docs (Task 8).
- Review Focus tests: #1 in Tasks 1/2/7; #2 in Task 1; #3 in Tasks 2/4/7; #4 in Task 4; #5 in Tasks 7 (and 1/2 effectiveRole).
- Type consistency: `SessionUser`, `Role`, `UserSummary`, `getRequestUser`, `getAuth`, `createMedia(input, ownerId)`, and route response shapes are defined in earlier task Interfaces blocks and reused unchanged.
- Branch note: `feat/auth` was based on local `origin/master` before the post-merge UI commits; executors work from the current branch files and should not pull unrelated `feat/gallery` commits into this plan.
