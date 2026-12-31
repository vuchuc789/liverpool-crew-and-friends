# Liverpool Crew & Friends — Gallery Design

## Intent

A single public website for the Liverpool Crew & Friends group: first a shared
memory gallery of photos and videos, later games (starting with Codenames) that
the group can play together. The site is hosted on Vercel.

Why: the group's memories are scattered across phones and chats, and there is
no shared place to relive them or hang out online. The gallery is the first
useful piece and establishes the stack, storage, and deployment setup that the
games will build on.

This milestone covers the gallery and the initial production deployment. Games
are a later milestone.

## Goals

- A public gallery page at `/` that anyone with the link can view without
  signing in.
- Only the site owner can upload and delete media for now. Admin access is
  gated by a single secret environment variable; real user accounts and
  per-friend auth come later.
- Photos and videos are stored in Vercel Blob and served through Vercel's CDN.
- Gallery metadata is stored in Postgres (Neon via Vercel Marketplace).
- The site is live on Vercel with written setup/deployment steps in the README.
- The gallery presents media on a date timeline and supports four themes with a
  handwritten look, as explored in the UI spike.

## Non-goals

- Multi-user accounts, friend logins, or per-user upload permissions.
- Comments, reactions, likes, or sharing controls.
- Albums or collections beyond grouping by date.
- Games (including Codenames) in this milestone.
- Video transcoding, automatic thumbnail generation, or editing.

## Anti-goals

- Writing runtime uploads into the Next.js `public/` directory.
- Exposing secrets (`ADMIN_SECRET`, Blob token, database URL) to the browser.
- Allowing unauthenticated visitors to create, modify, or delete media.
- Depending on long-lived WebSockets from Vercel serverless functions (the
  later games milestone will use a hosted realtime service or polling).

## Constraints and environment

- Repository starts from a fresh Next.js 16 App Router app, React 19, Tailwind
  CSS 4, TypeScript, pnpm, with Vercel deployment.
- On Vercel the runtime filesystem is read-only and ephemeral; uploaded files
  cannot be persisted in `public/` or anywhere else on the serverless
  filesystem. Media must be stored in object storage and served via CDN.
- Vercel serverless functions do not support long-lived WebSockets, which
  shapes the future games backend.
- The owner has a Vercel account; provisioning Blob and a Neon database may
  require the owner to authenticate with the Vercel CLI or dashboard.
- Environment variables required in production and local development:
  `BLOB_READ_WRITE_TOKEN`, `DATABASE_URL`, `ADMIN_SECRET`.

## Approaches considered

1. **Vercel Blob + Postgres (chosen).** Media uploads go to Vercel Blob,
   served over Vercel's CDN. An admin page protected by `ADMIN_SECRET` uploads
   photos/videos, including large videos via direct client uploads. Metadata
   lives in PostgreSQL (Neon via Vercel Marketplace), which is reused later for
   game rooms and scores. No redeploy is needed to add memories, and the repo
   stays small.
2. **Static `public/` folder committed to git.** Files are added locally,
   committed, and deployed with the app. Simple and CDN-served, but every
   upload requires a deploy, the repo grows quickly, and large videos are
   impractical. Rejected.
3. **Cloudinary + Postgres.** Strong video transcoding and image
   transformations, but adds another third-party service before we need
   transcoding. Rejected for this milestone; could be revisited if video
   handling becomes central.

## Design

### Visual design and themes

The UI is photo-first with a warm, personal feel and a handwritten typography
style.

- **Typography:** Caveat for display headings and timeline dates; Patrick Hand
  for body copy and UI controls (loaded through `next/font/google`).
- **Themes:** four themes selectable from a swatch control in the header:
  - Black (dark, default)
  - White (light)
  - Pastel pink
  - Pastel yellow
- Themes are implemented with CSS custom properties on
  `html[data-theme="..."]` and Tailwind colour tokens (page, ink, muted, card,
  line, pill, accent, accent-ink). All components use these tokens rather than
  hard-coded colours.
- The selected theme is saved in `localStorage` (`lcf-theme`) and applied by a
  tiny inline script before paint to avoid a flash of the wrong theme.

### Gallery page (`/`)

- Sticky header: Liverpool Crew & Friends wordmark, nav links (Gallery active,
  Games marked "Soon", Admin), and the four-theme swatch switcher.
- Hero: short introduction, count of photos and videos, and an "Add a memory"
  call to action linking to `/admin`.
- **Date timeline:** a horizontal line with date pivots, ordered newest first.
  Each pivot shows the date, location label, and number of memories for that
  date. If a date has media from several locations, its label joins the
  distinct non-empty location names with " · "; if none has a location, only
  the date and count are shown. Clicking a pivot selects that date and closes
  any open lightbox.
- **Day view:** below the timeline, the selected date's location, date, and
  memory count are shown, followed by that day's photos and videos in a
  responsive masonry grid. The newest date is selected by default.
- **Cards:** photos fill their card with a subtle hover zoom. Videos show a
  poster with play icon and duration badge when a poster/duration was captured
  during upload; otherwise they fall back to a plain video tile with a play
  icon and no duration badge. Hover/focus reveals the caption and location.
  Cards use a link-free button with an accessible label.
- **Lightbox:** clicking a card opens a full-screen viewer with full-size
  photo or playable video, caption, location, date, position counter, close
  button, previous/next buttons, and keyboard support (`Esc`, left/right
  arrows). Navigation stays within the currently selected date. Page scrolling
  is locked while open.
- Empty state when a date has no media (defensive; timeline only shows dates
  that have media).

### Admin (`/admin`)

- Login form asks for `ADMIN_SECRET`. A successful login sets a signed,
  `HttpOnly`, `Secure` (in production), `SameSite=Lax` cookie. Logout clears
  it.
- Authenticated view shows an upload form and a list of existing media with
  delete controls.
- Uploads support multiple files, drag-and-drop, and per-file progress. The
  memory date (defaults to today) and location are chosen once for the whole
  batch and applied to every file; each file gets its own optional caption.
- For videos, the browser reads the duration and captures a first-frame poster
  during upload. The poster is uploaded to Vercel Blob alongside the video. If
  capture fails, the video still uploads and the card uses the fallback tile.
- Uploads use Vercel Blob client uploads so large videos do not hit serverless
  request-body limits. The upload token route authorizes the request from the
  admin cookie.
- Accepted media: images and videos (validated by MIME type), configurable
  per-file size cap defaulting to 100 MB.
- Deleting a memory removes both the Blob object and the database row.
- All mutation endpoints reject requests without a valid admin cookie.

### Data model

One `media` table managed with Drizzle ORM and migrations:

- `id` — primary key (UUID or cuid)
- `blobUrl` — public Vercel Blob URL used for display
- `pathname` — Blob pathname used for deletion
- `contentType` — MIME type (image/\* or video/\*)
- `size` — bytes
- `width`, `height` — optional dimensions when known
- `caption` — optional text
- `location` — optional place label shown on the timeline and cards
- `posterUrl`, `posterPathname` — optional first-frame poster for videos
- `durationSeconds` — optional video duration
- `takenAt` — memory date (date); defaults to upload date and editable by admin
- `createdAt` — upload timestamp

The timeline groups by `takenAt` date (day granularity).

### API surface

- `POST /api/admin/login` — validate secret, set admin cookie.
- `POST /api/admin/logout` — clear admin cookie.
- `POST /api/upload` — Vercel Blob client-upload token handler, admin only.
- `GET /api/media` — public list of media.
- `POST /api/media` — create metadata row after upload, admin only.
- `DELETE /api/media/[id]` — delete Blob + row, admin only.

Exact route shapes and validation are left to the builder as long as the
authorization rules hold.

### Deployment and setup

- Provision Vercel Blob and Neon Postgres through Vercel Marketplace; set the
  three environment variables locally and in Vercel.
- Add a database migration script and document how to run it.
- Document local development (`.env.local`), Vercel deployment, and how to
  rotate `ADMIN_SECRET` in the README.

## What was decided by the owner

- Public viewing; authentication added later.
- Only the owner uploads and deletes for now.
- Approach 1: Vercel Blob + Postgres.
- Start with the gallery and initial deployment; games come later.
- Four themes: black (dark), white (light), pastel pink, pastel yellow.
- Handwritten font.
- Gallery arranged as a line with date pivots; clicking a pivot shows that
  date's photos and videos.

## Calls made by the builder (sign-off in design review)

- Drizzle ORM over raw SQL.
- Single gallery with date grouping, no albums.
- Native `<video>` playback, no server-side transcoding or thumbnails.
  Video posters/durations are captured in the browser during upload and stored
  as optional fields, with a card fallback if capture fails.
- Optional location and editable memory date on upload (needed for the date
  timeline to reflect when a memory happened, not when it was uploaded).
- One memory date and location per upload batch; captions are per file.
- Timeline pivots join distinct location names for that date with " · " and
  omit the label when no locations are set.
- Newest date selected by default; newest-first timeline order.
- Signed cookie session for the single admin secret.
- 100 MB default per-file upload cap, configurable.

## What is left to the builder

- Exact schema/migration setup and query layer.
- Route handler validation, error states, and upload progress UX.
- Styling and responsive details of the admin page and lightbox.
- Environment verification and the actual Vercel provisioning/deployment.
- Verification through lint, typecheck/build, and manual checks of upload,
  delete, theme persistence, timeline selection, and lightbox navigation.
- The UI spike currently in the working tree (sample data in
  `app/gallery-data.ts`, `app/gallery.tsx`, `app/theme-switcher.tsx`, demo
  assets in `public/demo/`, and placeholder `app/admin/page.tsx`) is reference
  for look and interaction; the production implementation should replace the
  sample data with real database/Blob data and remove demo assets.
