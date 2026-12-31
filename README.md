# Liverpool Crew & Friends Gallery

A public photo and video gallery for the Liverpool crew and friends, with an
owner-only admin area at `/admin`, four themes (black, white, pastel pink,
pastel yellow), and a date timeline grouped by memory day.

Media files are uploaded directly from the browser to Vercel Blob and their
metadata is stored in Neon Postgres (via Drizzle ORM). The gallery is public;
only requests with a valid admin session cookie can upload, create metadata,
or delete media.

## Requirements

- Node.js >= 22 (required by `@vercel/blob@3.0.1`)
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

   Required variables:

   - `BLOB_READ_WRITE_TOKEN` — Vercel Blob read/write token.
   - `DATABASE_URL` — Neon Postgres connection string (use `?sslmode=require`).
   - `ADMIN_SECRET` — a long random string; this is the password for `/admin`.

   All three variables are server-only and must never be exposed to the browser.

3. Apply database migrations:

   ```bash
   pnpm db:migrate
   ```

4. Start the development server:

   ```bash
   pnpm dev
   ```

   Open [http://localhost:3000](http://localhost:3000) for the gallery and
   [http://localhost:3000/admin](http://localhost:3000/admin) to log in with
   `ADMIN_SECRET`.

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
3. In **Project Settings → Environment Variables**, add `ADMIN_SECRET` with a
   long random value (for Production, Preview, and Development as needed).
4. Run the production migration locally with the production database URL:

   ```bash
   DATABASE_URL="postgresql://..." pnpm db:migrate
   ```

5. Deploy with `vercel --prod`, or merge the pull request into the production
   branch.

After deploying, verify:

- `/` loads the gallery.
- Theme switching persists after a page reload.
- `/admin` login works with `ADMIN_SECRET`.
- A test memory upload and delete both succeed.

Rotating `ADMIN_SECRET` in Vercel Project Settings invalidates all existing
admin sessions; users must log in again with the new secret.

## Deploying with GitHub Actions

- `.github/workflows/ci.yml` runs lint, typecheck, tests, and build on pull
  requests and pushes to `master`.
- `.github/workflows/deploy.yml` runs on pushes to `master` or manually from the
  Actions tab: it checks the code, runs `pnpm db:migrate` against production,
  builds, and deploys the prebuilt output to Vercel.

One-time GitHub setup:

1. Create the Vercel project and connect Vercel Blob and Neon Postgres as
   described above, and set `ADMIN_SECRET` in Vercel.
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
   `ADMIN_SECRET`) stay in Vercel Project Settings and are pulled by
   `vercel pull` during the workflow.

## Security notes

- Only requests with a valid `lcf_admin` session cookie (HMAC-SHA256 signed,
  `HttpOnly`, `Secure` in production, `SameSite=Lax`, 7-day expiry) can upload,
  create metadata, or delete media. Mutation routes return `401` otherwise.
- Media is uploaded directly from the browser to Vercel Blob via client uploads
  (`access: "public"`), restricted to `image/*` and `video/*` MIME types with a
  100 MB per-file cap.
- Uploads are never written to the repository or the serverless filesystem.
- Deleting a video removes both its video and poster blobs; if Blob deletion
  fails, the database row is kept so deletion can be retried.
