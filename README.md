# Liverpool Crew & Friends Gallery

A private photo and video gallery for the Liverpool crew and friends, with
Google login (Facebook optional), role-based access, a member/admin management area at
`/manage`, a hidden admin role-management screen at `/admin` (accessible only by visiting `/admin` directly), four themes
(black, white, pastel pink, pastel yellow), and a date timeline grouped by
memory day.

Media files are uploaded directly from the browser to Vercel Blob and their
metadata is stored in Neon Postgres (via Drizzle ORM). Authentication is handled
by Better Auth with database sessions stored in Postgres. Every page except
`/login` (the public sign-in entry point) requires sign-in.

## Authentication and roles

Users sign in with Google (and optionally Facebook when configured). New
accounts start as `guest`, which cannot view the gallery until an admin promotes
them.

| Role | Access |
| --- | --- |
| `guest` | Can sign in and see `/pending`; blocked from the gallery and member APIs. |
| `member` | Can view the full gallery, upload memories at `/manage`, and delete only their own memories. |
| `admin` | Everything a member can do, plus delete any memory and manage user roles at `/admin`. |

Pages:

- `/login` — signed-out login screen with Google (and optional Facebook) buttons.
- `/pending` — waiting screen for `guest` accounts, with a sign-out button.
- `/profile` — set a nickname shown in the header instead of the Google name (any signed-in user).
- `/` — the gallery (member/admin only).
- `/manage` — upload and manage memories (member/admin, linked from the gallery hero). Members see only their own uploads; admins see all uploads.
- `/admin` — hidden admin-only role management screen; not linked in navigation, accessible only by typing `/admin` directly. The protected `ADMIN_EMAIL` account is locked and cannot be changed.

Legacy media rows uploaded before ownership tracking have no owner
(`ownerId = null`): members can view them, but only admins can delete them.

## Requirements

- Node.js >= 26
- pnpm 12.31.0

## Local setup

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Copy the environment example and fill in real values:

   ```bash
   cp .env.example .env.local
   ```

   Required variables (all server-only; never expose them to the browser):

   - `BLOB_READ_WRITE_TOKEN` — Vercel Blob read/write token.
   - `DATABASE_URL` — Postgres connection string (use `?sslmode=require` for
     Neon production; locally use the docker-compose Postgres URL).
   - `BETTER_AUTH_SECRET` — a long random string used by Better Auth to sign
     sessions/cookies. Generate one with
     `openssl rand -base64 32`.
   - `BETTER_AUTH_URL` — `http://localhost:3000` locally; the production site
     URL (for example `https://your-domain.vercel.app`) in production.
   - `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` — from a Google Cloud OAuth
     client.
   - `FACEBOOK_CLIENT_ID` and `FACEBOOK_CLIENT_SECRET` — optional; only needed
     to enable Facebook Login. Facebook Login in the UK requires business
     verification, so leave these unset to run Google-only and hide the Facebook
     button.
   - `ADMIN_EMAIL` — email address of the immutable bootstrap admin (matched
     trimmed and case-insensitively).

3. Set up Google OAuth:

   - In Google Cloud Console, create or select a project and configure the
     OAuth consent screen.
   - Create an **OAuth 2.0 Client ID** of type **Web application**.
   - Add authorized redirect URIs:
     - `http://localhost:3000/api/auth/callback/google`
     - `https://<production-domain>/api/auth/callback/google`
   - Copy the client ID and client secret into `GOOGLE_CLIENT_ID` and
     `GOOGLE_CLIENT_SECRET`.

4. (Optional) Set up Facebook Login:

   - Facebook Login in the UK requires business verification, so it is disabled
     unless both Facebook env vars are set.
   - If you enable it: in Meta for Developers, create an app and add the
     **Facebook Login** product; add redirect URIs
     `http://localhost:3000/api/auth/callback/facebook` and
     `https://<production-domain>/api/auth/callback/facebook`; make the app
     live (or add test users in development mode); copy the App ID and App
     Secret into `FACEBOOK_CLIENT_ID` and `FACEBOOK_CLIENT_SECRET`.

5. Apply database migrations:

   ```bash
   pnpm db:migrate
   ```

   This creates the Better Auth tables (`users`, `sessions`, `accounts`,
   `verification`) and the `media.owner_id` column/foreign key.

6. Start the development server:

   ```bash
   pnpm dev
   ```

   Open [http://localhost:3000](http://localhost:3000). Signed-out visitors are
   redirected to [http://localhost:3000/login](http://localhost:3000/login).

### `ADMIN_EMAIL` behavior

- The account whose email matches `ADMIN_EMAIL` (trimmed, case-insensitive) is
  always treated as `admin`, even if its stored role differs. On first login it
  is created/updated as the protected admin.
- The protected admin's role cannot be changed through the admin UI or API
  (`403`); the UI shows that row as locked.
- If `ADMIN_EMAIL` is unset, empty, or invalid, the app still runs and builds;
  there is simply no protected/env admin. No account is auto-promoted, so until
  you set `ADMIN_EMAIL` (or promote someone manually in SQL) nobody can reach
  the admin screens.

### Promoting roles manually

You can promote (or change) a role directly in Postgres when needed, for
example to bootstrap a member/admin before `ADMIN_EMAIL` is set:

```sql
UPDATE users SET role = 'member' WHERE email = 'friend@example.com';
UPDATE users SET role = 'admin' WHERE email = 'owner@example.com';
```

Valid roles are `guest`, `member`, and `admin`.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the Next.js development server. |
| `pnpm build` | Create a production build. |
| `pnpm start` | Serve the production build. |
| `pnpm lint` | Run ESLint. |
| `pnpm test` | Run the Vitest suite once. |
| `pnpm typecheck` | Generate Next.js route types and type-check the project. |
| `pnpm db:generate` | Generate Drizzle SQL migrations from `db/schema.ts`. |
| `pnpm db:migrate` | Apply pending migrations to `DATABASE_URL`. |

## Vercel deployment

1. Import this repository in Vercel.
2. From the Vercel Marketplace, create/connect a **Vercel Blob** store and a
   **Neon** Postgres database. Connecting them adds `BLOB_READ_WRITE_TOKEN` and
   `DATABASE_URL` to the project's environment variables.
3. In **Project Settings → Environment Variables**, add the auth variables for
   Production, Preview, and Development as needed:
   - `BETTER_AUTH_SECRET`
   - `BETTER_AUTH_URL` (set the production URL for the Production environment;
     use the preview URL/domain for Preview if you want OAuth there)
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
   - `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET` (optional; omit to hide
     Facebook login)
   - `ADMIN_EMAIL`

   Make sure the production OAuth redirect URIs
   (`https://<production-domain>/api/auth/callback/google`, and the Facebook
   equivalent if enabled) match `BETTER_AUTH_URL`.
4. Run the production migration locally with the production database URL:

   ```bash
   DATABASE_URL="postgresql://..." pnpm db:migrate
   ```

5. Deploy with `vercel --prod`, or merge the pull request into the production
   branch.

After deploying, verify:

- `/` redirects signed-out visitors to `/login`.
- Signing in with Google (and Facebook if configured) works, and lands on the
  expected page (`/pending` for guests, `/` for members/admins).
- The `ADMIN_EMAIL` account is treated as admin and its row is locked at
  `/admin`.
- Theme switching persists after a page reload.
- A member upload and delete of their own memory succeed; a member cannot
  delete another member's memory; an admin can delete any memory.
- Role changes made at `/admin` take effect on the user's next request.

Rotating `BETTER_AUTH_SECRET` in Vercel Project Settings invalidates existing
sessions; users must sign in again. If you change OAuth credentials, update the
matching provider environment variables and redirect URIs.

## Deploying with GitHub Actions

- `.github/workflows/ci.yml` runs lint, typecheck, tests, and build on pull
  requests and pushes to `master` using Node 26.
- `.github/workflows/deploy.yml` runs on pushes to `master` or manually from the
  Actions tab: it checks the code, runs `pnpm db:migrate` against production,
  builds, and deploys the prebuilt output to Vercel using Node 26.

One-time GitHub setup:

1. Create the Vercel project and connect Vercel Blob and Neon Postgres as
   described above, and set the auth environment variables
   (`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`,
   `GOOGLE_CLIENT_SECRET`, optional `FACEBOOK_CLIENT_ID`/`FACEBOOK_CLIENT_SECRET`,
   `ADMIN_EMAIL`) in Vercel.
2. Add these repository secrets under **Settings → Secrets and variables →
   Actions**:
   - `VERCEL_TOKEN` — Vercel account token (**Account Settings → Tokens**).
   - `VERCEL_ORG_ID` — from `.vercel/project.json` after `vercel link`, or
     **Project Settings → General**.
   - `VERCEL_PROJECT_ID` — same.
   - `PRODUCTION_DATABASE_URL` — Neon production connection string used only
     for migrations (prefer the direct/unpooled URL with `?sslmode=require`).
3. Disable Vercel's automatic Git deployments for the project (disconnect the
   Git integration, or set **Ignored Build Step** to `exit 0`) so only the
   GitHub Actions workflow deploys production.
4. Merge to `master` or run **Deploy production** manually from the Actions
   tab. The runtime variables (`BLOB_READ_WRITE_TOKEN`, `DATABASE_URL`,
   `BETTER_AUTH_*`, OAuth client credentials, and `ADMIN_EMAIL`) stay in Vercel
   Project Settings and are pulled by `vercel pull` during the workflow.

## Security notes

- Authentication uses Better Auth with Google OAuth (optional Facebook OAuth)
  and server-side database sessions. Session cookies are managed by Better Auth and
  are `HttpOnly`; role and ownership checks always read the current user from
  the database, so role changes take effect on the next request.
- Every page and mutation is guarded server-side: signed-out API requests
  return `401`, guests receive `403` (and are redirected to `/pending` on
  pages), and mutations never run storage/database writes without an authorized
  session.
- Members can delete only their own media (`media.ownerId === session user id`);
  admins can delete all media, including legacy rows with `ownerId = null`.
- The `ADMIN_EMAIL` account is always treated as admin and cannot be demoted
  through the app.
- Media is uploaded directly from the browser to Vercel Blob via client uploads
  (`access: "public"`), restricted to `image/*` and `video/*` MIME types with a
  100 MB per-file cap. Blob URLs remain public if someone has the direct URL.
- Uploads are never written to the repository or the serverless filesystem.
- Deleting a video removes both its video and poster blobs; if Blob deletion
  fails, the database row is kept so deletion can be retried.
