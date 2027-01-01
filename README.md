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
- `/profile` — set a nickname shown in the header instead of the Google name (member/admin only).
- `/` — the gallery (member/admin only).
- `/manage` — upload and manage memories (member/admin, linked from the gallery hero). Members see only their own uploads; admins see all uploads.
- `/admin` — hidden admin-only role management screen; not linked in navigation, accessible only by typing `/admin` directly. The protected `ADMIN_EMAIL` account is locked and cannot be changed.

Legacy media rows uploaded before ownership tracking have no owner
(`ownerId = null`): members can view them, but only admins can delete them.

## Codenames

Members and admins can play a persistent, real-time Codenames game at `/games`.
Guests and signed-out visitors are blocked like the rest of the app (`/pending`
or `/login` redirects; `401`/`403` from APIs and the WebSocket route).

Roles and rules:

- **Lobby (`/games`)** — any member can create a room (up to
  `CODENAMES_MAX_ROOMS`, default `2`) and join one room at a time. Each user can
  only be in one active room.
- **Room (`/games/codenames/[roomId]`)** — before the game starts, players pick
  red or blue teams and at most one spymaster per team. A team needs at least
  one guesser and both teams need a spymaster to start; the room needs at least
  `4` players. Any player can leave at any time; the last member leaving closes
  the room. Randomize teams balances players while keeping spymaster flags
  attached.
- **Board** — 25 words, randomly drawn server-side. The starting team gets 9
  agents, the other team 8, 7 neutral cards, and 1 assassin. Either spymaster can
  draw/redraw the whole board or a single word and draw/redraw the map before
  start; the last draw wins. Any board redraw, roster/team/spymaster change, or
  randomize resets both Ready states. Both spymasters marking Ready starts the
  game.
- **Play** — the active spymaster gives a single-word clue and a number from
  1–9 that cannot match an unrevealed board word. The active team's guessers
  select one face-down card at a time; all currently connected active-team
  guessers must Agree before the spymaster can reveal it. Changing the
  selection clears agreements. Up to `clueNumber + 1` guesses are allowed;
  revealing a wrong-team or neutral card ends the turn, revealing the assassin
  loses immediately, and revealing all of your team's agents wins. If a
  spymaster leaves or disconnects mid-game, the room pauses until they
  reconnect; their seat stays reserved.
- **Hidden information** — guessers and the opposing team never receive the
  board map, unrevealed card colors, or assassin in API or WebSocket payloads.
  Spymasters see the map; the finished view reveals the full board. Game state
  is stored in Postgres and role-filtered snapshots are rebuilt from Postgres on
  reconnect/refresh.
- **Rematch** — after a game ends the full board and winner are shown, and the
  room can return to team picking while keeping previous selections.

Routes:

- `/games` — games lobby.
- `/games/codenames/[roomId]` — room, team picking, playing board, and finished
  view.
- `/api/codenames/rooms` — list/create rooms.
- `/api/codenames/rooms/[id]` and `/api/codenames/rooms/[id]/join`,
  `.../leave` — room snapshot and membership actions.
- `/api/codenames/ws` — authenticated WebSocket upgrade for real-time events.

Environment variables:

- `REDIS_URL` — Redis connection string used for pub/sub fan-out and presence.
  Server-only. Locally `redis://localhost:6379`; in production use the Redis
  Cloud connection string from the Vercel Marketplace integration.
- `CODENAMES_MAX_ROOMS` — maximum active rooms, default `2`. Missing or invalid
  values fall back to the default.
- `CODENAMES_MAX_PLAYERS` — maximum players per room, default `10`. Missing or
  invalid values fall back to the default; values below the minimum of `4` are
  clamped to `4`.

Local setup:

- Start Redis alongside Postgres: `docker compose up -d redis` (or
  `docker compose up -d` for all services).
- Apply migrations with `pnpm db:migrate` so the Codenames tables exist.
- Local WebSocket testing requires `vercel dev` (Vercel CLI **>=54.14.2**)
  rather than `pnpm dev`/`next dev`. Plain `next dev` cannot upgrade WebSocket
  connections, so use `pnpm dlx vercel@latest dev` (after `vercel link`/login)
  while Redis and Postgres are running locally.

Production setup on Vercel:

- From the Vercel Marketplace, connect a **Redis Cloud** store to the project.
  This adds `REDIS_URL` to the project's environment variables.
- Enable **Fluid Compute** for the project so Vercel Functions can serve
  WebSockets at `/api/codenames/ws`. Each connection stays on one instance and
  closes at the function maximum duration; clients reconnect and reload state
  from Postgres, and Redis pub/sub fans out updates between instances.
- Optionally set `CODENAMES_MAX_ROOMS` / `CODENAMES_MAX_PLAYERS` in Project
  Settings → Environment Variables.

Manual multi-browser verification checklist (two different member accounts in
separate browser profiles):

- Both members see the room in `/games`, join, and pick different red/blue
  teams with one spymaster each.
- A guesser cannot see the spymaster's colored map before/during play; the
  spymaster can draw/redraw the board and map, and any redraw resets both Ready
  states.
- Both spymasters mark Ready and the game starts with the expected 9/8/7/1
  card counts.
- A spymaster gives a clue; guessers select a card and Agree; the spymaster
  reveals it and the result/turn advances correctly.
- Refreshing or reconnecting a browser restores the current room/game state
  from Postgres without leaking hidden colors to guessers.
- A new member can join mid-game as a guesser and pick a team.
- Leaving clears memberships; the last member leaving closes the room, and
  leaving/reconnecting a spymaster pauses and resumes play.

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
   - `REDIS_URL` — Redis connection string for Codenames real-time pub/sub
     (local default `redis://localhost:6379`).
   - `CODENAMES_MAX_ROOMS` — optional; maximum active Codenames rooms (default
     `2`).
   - `CODENAMES_MAX_PLAYERS` — optional; maximum players per Codenames room
     (default `10`, minimum `4`).

3. Start local services (Postgres, Redis, and optionally pgAdmin):

   ```bash
   docker compose up -d
   ```

   For Codenames only, `docker compose up -d redis` starts just Redis.

4. Set up Google OAuth:

   - In Google Cloud Console, create or select a project and configure the
     OAuth consent screen.
   - Create an **OAuth 2.0 Client ID** of type **Web application**.
   - Add authorized redirect URIs:
     - `http://localhost:3000/api/auth/callback/google`
     - `https://<production-domain>/api/auth/callback/google`
   - Copy the client ID and client secret into `GOOGLE_CLIENT_ID` and
     `GOOGLE_CLIENT_SECRET`.

5. (Optional) Set up Facebook Login:

   - Facebook Login in the UK requires business verification, so it is disabled
     unless both Facebook env vars are set.
   - If you enable it: in Meta for Developers, create an app and add the
     **Facebook Login** product; add redirect URIs
     `http://localhost:3000/api/auth/callback/facebook` and
     `https://<production-domain>/api/auth/callback/facebook`; make the app
     live (or add test users in development mode); copy the App ID and App
     Secret into `FACEBOOK_CLIENT_ID` and `FACEBOOK_CLIENT_SECRET`.

6. Apply database migrations:

   ```bash
   pnpm db:migrate
   ```

   This creates the Better Auth tables (`users`, `sessions`, `accounts`,
   `verification`), the `media.owner_id` column/foreign key, and the Codenames
   tables (rooms, members, games, cards, clues, agreements).

7. Start the development server:

   ```bash
   pnpm dev
   ```

   Open [http://localhost:3000](http://localhost:3000). Signed-out visitors are
   redirected to [http://localhost:3000/login](http://localhost:3000/login).

   For Codenames WebSocket development, use `vercel dev` (CLI **>=54.14.2**)
   instead of `pnpm dev`, because `next dev` cannot upgrade WebSocket
   connections. Keep local Postgres and Redis running.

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
2. From the Vercel Marketplace, create/connect a **Vercel Blob** store, a
   **Neon** Postgres database, and a **Redis Cloud** store. Connecting them adds
   `BLOB_READ_WRITE_TOKEN`, `DATABASE_URL`, and `REDIS_URL` to the project's
   environment variables.
3. Enable **Fluid Compute** for the project so Vercel Functions can serve the
   Codenames WebSocket at `/api/codenames/ws`.
4. In **Project Settings → Environment Variables**, add the auth and game
   variables for Production, Preview, and Development as needed:
   - `BETTER_AUTH_SECRET`
   - `BETTER_AUTH_URL` (set the production URL for the Production environment;
     use the preview URL/domain for Preview if you want OAuth there)
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
   - `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET` (optional; omit to hide
     Facebook login)
   - `ADMIN_EMAIL`
   - `CODENAMES_MAX_ROOMS` (optional, default `2`)
   - `CODENAMES_MAX_PLAYERS` (optional, default `10`, minimum `4`)

   Make sure the production OAuth redirect URIs
   (`https://<production-domain>/api/auth/callback/google`, and the Facebook
   equivalent if enabled) match `BETTER_AUTH_URL`.
5. Run the production migration locally with the production database URL:

   ```bash
   DATABASE_URL="postgresql://..." pnpm db:migrate
   ```

6. Deploy with `vercel --prod`, or merge the pull request into the production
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
- `/games` lists Codenames rooms for members/admins; real-time updates work
  over `/api/codenames/ws` with Redis connected, and refresh/reconnect restores
  game state from Postgres.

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

1. Create the Vercel project and connect Vercel Blob, Neon Postgres, and Redis
   Cloud as described above, enable Fluid Compute, and set the auth/game
   environment variables (`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`,
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, optional
   `FACEBOOK_CLIENT_ID`/`FACEBOOK_CLIENT_SECRET`, `ADMIN_EMAIL`, optional
   `CODENAMES_MAX_ROOMS`/`CODENAMES_MAX_PLAYERS`) in Vercel. `REDIS_URL` is
   added by the Redis Cloud Marketplace integration.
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
   `REDIS_URL`, `BETTER_AUTH_*`, OAuth client credentials, `ADMIN_EMAIL`, and
   optional Codenames config) stay in Vercel Project Settings and are pulled by
   `vercel pull` during the workflow. The workflow's migrate step only needs
   `PRODUCTION_DATABASE_URL`; Codenames tables are created by
   `pnpm db:migrate`.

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
