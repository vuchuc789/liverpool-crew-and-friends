# Gallery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the public Liverpool Crew & Friends gallery with owner-only uploads, Vercel Blob storage, Neon Postgres metadata, date timeline, four themes, and Vercel deployment.

**Architecture:** Next.js 16 App Router renders the gallery from a Neon Postgres `media` table (Drizzle ORM), streams dynamic data inside a Suspense boundary under `cacheComponents`, and serves media from Vercel Blob URLs. A single admin secret gates upload token generation, metadata creation, and deletion; videos capture their poster/duration in the browser with a safe fallback.

**Tech Stack:** Next.js 16.5.3, React 19.3.1, Tailwind CSS 4.3.3, TypeScript, pnpm 12.31.0, Drizzle ORM + `@neondatabase/serverless`, `@vercel/blob`, Zod, Vitest + React Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-31-gallery-design.md`

## Global Constraints

- Keep Next.js 16.5.3, React 19.3.1, Tailwind CSS 4.3.3, and pnpm 12.31.0; TypeScript stays strict.
- Serve the gallery publicly at `/`; only requests with a valid admin session cookie may upload, create metadata, or delete.
- `ADMIN_SECRET`, `BLOB_READ_WRITE_TOKEN`, and `DATABASE_URL` are server-only; never expose them to the browser.
- Admin cookie is named `lcf_admin`, signed with HMAC-SHA256, `HttpOnly`, `Secure` in production, `SameSite=Lax`, `Path=/`, and expires after 7 days.
- Media uploads use Vercel Blob client uploads (`@vercel/blob/client`) with `access: "public"`, accept only `image/*` and `video/*`, and default to a 100 MB per-file cap (`MAX_UPLOAD_BYTES = 100 * 1024 * 1024`).
- Never write uploads to the repository or serverless filesystem.
- `media` table stores `id`, `blobUrl`, `pathname`, `contentType`, `size`, optional `width`/`height`, optional `caption`/`location`, optional `posterUrl`/`posterPathname`, optional `durationSeconds`, `takenAt` (`YYYY-MM-DD`), and `createdAt`.
- One memory date and location apply to an upload batch; captions are per file.
- Timeline groups by `takenAt` day, newest first; pivot labels join distinct non-empty locations with `" · "` and omit the label if there are none.
- Four themes: `black` (default), `white`, `pink`, `yellow`, set on `html[data-theme]` and persisted in `localStorage` key `lcf-theme`; fonts are Caveat (display) and Patrick Hand (UI/body).
- No server-side video transcoding or thumbnail generation; capture video poster/duration in the browser and fall back when capture fails.
- Dynamic database reads in Server Components sit inside `<Suspense>` and call `await connection()` before querying, because `cacheComponents: true` is enabled.

## Review Focus

1. **Video poster capture fails** (corrupt codec, jsdom/browser error): the video must still upload and cards must render a fallback tile with no broken image.
2. **One date has media at several locations**: the pivot label must list distinct locations joined by `" · "` and omit empty labels, never duplicates or `"undefined"`.
3. **Lying or hostile upload metadata** (non-image/video MIME, oversized file, impossible date, HTML/script in caption): mutation routes must reject invalid metadata and rendered text must stay plain text.
4. **Missing, expired, or tampered admin cookie**: login-only routes must return 401 and must not call Blob/DB mutation functions.
5. **Delete fails partway**: if Blob deletion throws, the DB row must remain so deletion can be retried; deleting a video must delete both the video and poster blobs.

---

## File Structure

- `lib/media.ts` — media types, limits, Zod metadata schema, MIME/date/duration helpers, date grouping and location label formatting.
- `lib/media-store.ts` — Drizzle row mapping and media queries/mutations.
- `lib/auth.ts` — admin secret comparison, signed session token, cookie parsing and request guard.
- `db/schema.ts` — Drizzle `media` table definition.
- `db/index.ts` — lazy Neon HTTP database factory.
- `drizzle.config.ts`, `scripts/migrate.ts`, `drizzle/` — Drizzle config, migration runner, generated SQL migrations.
- `app/api/admin/login/route.ts`, `logout/route.ts`, `session/route.ts` — admin auth route handlers.
- `app/api/upload/route.ts` — Vercel Blob client-upload token handler.
- `app/api/media/route.ts`, `app/api/media/[id]/route.ts` — public listing, admin metadata creation, admin delete.
- `app/gallery.tsx` — client timeline, day view, cards, lightbox (adapt existing spike).
- `app/page.tsx` — server shell with Suspense and DB-backed gallery content.
- `app/theme-switcher.tsx`, `app/layout.tsx`, `app/globals.css` — existing four-theme UI and handwritten fonts (keep, add tests).
- `app/admin/page.tsx`, `app/admin/admin-client.tsx`, `app/admin/capture-video-poster.ts` — admin UI and browser video metadata capture.
- `next.config.ts` — allow Vercel Blob hostnames in `next/image`.
- `.env.example`, `.gitignore`, `README.md` — setup, env, and deployment docs.
- `vitest.config.ts`, `tests/setup.tsx`, `tests/*.test.{ts,tsx}` — test harness and tests.
- Remove after wiring: `app/gallery-data.ts`, `public/demo/*` (spike sample data/assets).

---

### Task 1: Test harness and media domain logic

**Files:**
- Create: `vitest.config.ts`
- Create: `tests/setup.tsx`
- Create: `lib/media.ts`
- Test: `tests/media.test.ts`
- Modify: `package.json`

**Interfaces:**
- Consumes: existing Next.js/React/TypeScript project.
- Produces:
  - `type MediaKind = "photo" | "video"`
  - `type GalleryMedia = { id: string; type: MediaKind; url: string; posterUrl: string | null; width: number | null; height: number | null; caption: string | null; location: string | null; takenAt: string; durationSeconds: number | null; size: number; createdAt: string }`
  - `type DateGroup = { date: string; locations: string[]; items: GalleryMedia[] }`
  - `type CreateMediaInput = { blobUrl: string; pathname: string; contentType: string; size: number; width?: number | null; height?: number | null; caption?: string | null; location?: string | null; takenAt: string; posterUrl?: string | null; posterPathname?: string | null; durationSeconds?: number | null }`
  - `const MAX_UPLOAD_BYTES = 100 * 1024 * 1024`
  - `getMediaKind(contentType: string): MediaKind | null`
  - `isAllowedUpload(contentType: string, size: number): boolean`
  - `isValidIsoDate(value: string): boolean`
  - `formatDuration(seconds: number | null): string | null` (`10` → `"0:10"`, `75` → `"1:15"`, `null` → `null`)
  - `formatLocationLabel(locations: string[]): string`
  - `groupMediaByDate(items: GalleryMedia[]): DateGroup[]`
  - `const createMediaSchema` (Zod schema producing `CreateMediaInput`-compatible data; fields as above with `blobUrl`/`posterUrl` valid URLs, non-empty `pathname`, `contentType` refined by `getMediaKind`, `size` ≤ `MAX_UPLOAD_BYTES`, `takenAt` refined by `isValidIsoDate`, caption ≤ 500 chars, location ≤ 120 chars)

- [ ] **Step 1: Install dependencies and test config**

Run: `pnpm add zod && pnpm add -D vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/dom @testing-library/user-event`

Add `"test": "vitest run"` and `"test:watch": "vitest"` to `package.json` scripts. Create `vitest.config.ts` with `@vitejs/plugin-react`, `resolve.alias["@"] = path.resolve(__dirname, ".")`, `test.environment = "node"`, `test.setupFiles = ["./tests/setup.tsx"]`, and `test.include = ["tests/**/*.test.{ts,tsx}"]`. Create `tests/setup.tsx` that mocks `next/image` as a plain `<img>` (forwarding `src`, `alt`, and other attributes; pass `fill` as `data-fill`) and registers `afterEach(cleanup)` from `@testing-library/react`.

- [ ] **Step 2: Write failing domain tests**

Create `tests/media.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  MAX_UPLOAD_BYTES,
  createMediaSchema,
  formatDuration,
  formatLocationLabel,
  getMediaKind,
  groupMediaByDate,
  isAllowedUpload,
  isValidIsoDate,
  type GalleryMedia,
} from "@/lib/media";

function media(overrides: Partial<GalleryMedia>): GalleryMedia {
  return {
    id: "m1", type: "photo", url: "https://x/public/a.jpg", posterUrl: null,
    width: 100, height: 100, caption: "c", location: null,
    takenAt: "2026-08-14", durationSeconds: null, size: 10,
    createdAt: "2026-08-14T10:00:00.000Z", ...overrides,
  };
}

describe("media domain", () => {
  it("detects photo/video MIME types", () => {
    expect(getMediaKind("image/jpeg")).toBe("photo");
    expect(getMediaKind("video/mp4")).toBe("video");
    expect(getMediaKind("application/pdf")).toBeNull();
    expect(getMediaKind("")).toBeNull();
  });

  it("enforces type and 100 MB limit inclusively", () => {
    expect(isAllowedUpload("image/jpeg", MAX_UPLOAD_BYTES)).toBe(true);
    expect(isAllowedUpload("image/jpeg", MAX_UPLOAD_BYTES + 1)).toBe(false);
    expect(isAllowedUpload("application/pdf", 10)).toBe(false);
  });

  it("validates real calendar ISO dates", () => {
    expect(isValidIsoDate("2026-08-14")).toBe(true);
    expect(isValidIsoDate("2026-02-30")).toBe(false);
    expect(isValidIsoDate("14/08/2026")).toBe(false);
  });

  it("formats durations and location labels", () => {
    expect(formatDuration(10)).toBe("0:10");
    expect(formatDuration(75)).toBe("1:15");
    expect(formatDuration(null)).toBeNull();
    expect(formatLocationLabel(["Albert Dock", "Pier Head"])).toBe("Albert Dock · Pier Head");
    expect(formatLocationLabel(["", "  "])).toBe("");
  });

  it("groups by date newest first with distinct non-empty locations", () => {
    const groups = groupMediaByDate([
      media({ id: "a", takenAt: "2026-06-21", location: "Sefton Park", createdAt: "2026-06-22T10:00:00.000Z" }),
      media({ id: "b", takenAt: "2026-08-14", location: "Albert Dock", createdAt: "2026-08-14T10:00:00.000Z" }),
      media({ id: "c", takenAt: "2026-08-14", location: "Pier Head", createdAt: "2026-08-15T10:00:00.000Z" }),
      media({ id: "d", takenAt: "2026-08-14", location: "Albert Dock", createdAt: "2026-08-16T10:00:00.000Z" }),
      media({ id: "e", takenAt: "2026-08-14", location: null }),
    ]);
    expect(groups.map((g) => g.date)).toEqual(["2026-08-14", "2026-06-21"]);
    expect(groups[0].locations).toEqual(["Albert Dock", "Pier Head"]);
    expect(groups[0].items.map((i) => i.id).slice(0, 3)).toEqual(["d", "c", "b"]);
  });

  it("rejects invalid create metadata", () => {
    const base = {
      blobUrl: "https://x.public.blob.vercel-storage.com/a.jpg",
      pathname: "memories/a.jpg", contentType: "image/jpeg", size: 10,
      takenAt: "2026-08-14",
    };
    expect(createMediaSchema.safeParse(base).success).toBe(true);
    expect(createMediaSchema.safeParse({ ...base, blobUrl: "not-a-url" }).success).toBe(false);
    expect(createMediaSchema.safeParse({ ...base, contentType: "application/pdf" }).success).toBe(false);
    expect(createMediaSchema.safeParse({ ...base, size: MAX_UPLOAD_BYTES + 1 }).success).toBe(false);
    expect(createMediaSchema.safeParse({ ...base, takenAt: "2026-02-30" }).success).toBe(false);
  });
});
```

- [ ] **Step 3: Run tests and verify they fail**

Run: `pnpm test -- tests/media.test.ts`
Expected: FAIL because `@/lib/media` does not exist.

- [ ] **Step 4: Implement `lib/media.ts`**

Use `zod` for `createMediaSchema`. `getMediaKind` checks `contentType.toLowerCase().startsWith("image/")` / `"video/"`. `isAllowedUpload` requires `getMediaKind(contentType) !== null && size > 0 && size <= MAX_UPLOAD_BYTES`. `isValidIsoDate` checks `/^\d{4}-\d{2}-\d{2}$/` and confirms the parsed UTC date round-trips to the same YYYY-MM-DD. `formatDuration` returns `null` for `null` or non-finite values and otherwise `M:SS` with seconds zero-padded. `groupMediaByDate` groups by `takenAt`, sorts groups by date descending, sorts each group's items by `createdAt` descending, and builds `locations` from unique trimmed non-empty values in item order. `formatLocationLabel` filters trimmed non-empty values and joins with `" · "`.

- [ ] **Step 5: Run tests and verify they pass**

Run: `pnpm test -- tests/media.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add package.json pnpm-lock.yaml vitest.config.ts tests/setup.tsx lib/media.ts tests/media.test.ts
git commit -m "add media domain model and test harness"
```

---

### Task 2: Database schema, migrations, and media store

**Files:**
- Create: `db/schema.ts`
- Create: `db/index.ts`
- Create: `drizzle.config.ts`
- Create: `scripts/migrate.ts`
- Create: `lib/media-store.ts`
- Create: `drizzle/` (generated migration)
- Test: `tests/media-store.test.ts`
- Modify: `package.json`

**Interfaces:**
- Consumes: `GalleryMedia`, `CreateMediaInput`, `getMediaKind` from `@/lib/media`.
- Produces:
  - `const media = pgTable("media", ...)` exported from `@/db/schema`
  - `type MediaRow = typeof media.$inferSelect`
  - `getDb(): NeonHttpDatabase` (lazy; reads `process.env.DATABASE_URL`, throws if missing)
  - `toGalleryMedia(row: MediaRow): GalleryMedia`
  - `listMedia(): Promise<GalleryMedia[]>`
  - `createMedia(input: CreateMediaInput): Promise<GalleryMedia>`
  - `findMediaForDeletion(id: string): Promise<{ id: string; pathname: string; posterPathname: string | null } | null>`
  - `deleteMediaRow(id: string): Promise<void>`

- [ ] **Step 1: Install dependencies and write failing store tests**

Run: `pnpm add drizzle-orm @neondatabase/serverless && pnpm add -D drizzle-kit tsx`

Create `tests/media-store.test.ts`:

```ts
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { media } from "@/db/schema";
import { toGalleryMedia } from "@/lib/media-store";

const baseRow = {
  id: "m1", blobUrl: "https://x.public.blob.vercel-storage.com/a.jpg",
  pathname: "memories/a.jpg", contentType: "image/jpeg", size: 123,
  width: 900, height: 1200, caption: "Dock", location: "Albert Dock",
  posterUrl: null, posterPathname: null, durationSeconds: null,
  takenAt: "2026-08-14", createdAt: new Date("2026-08-15T10:00:00.000Z"),
};

describe("media store", () => {
  it("defines all media columns", () => {
    expect(Object.keys(getTableColumns(media)).sort()).toEqual([
      "blobUrl", "caption", "contentType", "createdAt", "durationSeconds",
      "height", "id", "location", "pathname", "posterPathname", "posterUrl",
      "size", "takenAt", "width",
    ]);
  });

  it("maps photo and video rows to GalleryMedia", () => {
    expect(toGalleryMedia(baseRow)).toEqual({
      id: "m1", type: "photo", url: "https://x.public.blob.vercel-storage.com/a.jpg",
      posterUrl: null, width: 900, height: 1200, caption: "Dock",
      location: "Albert Dock", takenAt: "2026-08-14", durationSeconds: null,
      size: 123, createdAt: "2026-08-15T10:00:00.000Z",
    });
    const video = toGalleryMedia({
      ...baseRow, id: "v1", contentType: "video/mp4",
      posterUrl: "https://x/poster.jpg", posterPathname: "posters/p.jpg",
      durationSeconds: 10,
    });
    expect(video.type).toBe("video");
    expect(video.posterUrl).toBe("https://x/poster.jpg");
    expect(video.durationSeconds).toBe(10);
  });
});
```

- [ ] **Step 2: Run tests and verify they fail**

Run: `pnpm test -- tests/media-store.test.ts`
Expected: FAIL because `@/db/schema` and `@/lib/media-store` do not exist.

- [ ] **Step 3: Implement schema, DB factory, migration runner, and store**

- `db/schema.ts`: `media` table with `id uuid defaultRandom primaryKey`, `blobUrl text notNull`, `pathname text notNull unique`, `contentType text notNull`, `size integer notNull`, nullable `width`/`height` integers, nullable `caption`/`location` text, nullable `posterUrl`/`posterPathname` text, nullable `durationSeconds` integer, `takenAt date mode: "string" notNull`, `createdAt timestamp withTimezone defaultNow notNull`.
- `db/index.ts`: lazy singleton `getDb()` using `drizzle(neon(process.env.DATABASE_URL), { schema })` from `drizzle-orm/neon-http` + `@neondatabase/serverless`; do not read env at module import time.
- `drizzle.config.ts`: dialect `postgresql`, schema `./db/schema.ts`, out `./drizzle`, `dbCredentials.url = process.env.DATABASE_URL ?? "postgresql://placeholder"`.
- `scripts/migrate.ts`: call `migrate(getDb(), { migrationsFolder: "./drizzle" })` imported from `drizzle-orm/neon-http/migrator` and exit 1 with a clear message if `DATABASE_URL` is missing.
- `lib/media-store.ts`: implement `toGalleryMedia` (map `blobUrl` → `url`, `contentType` → `getMediaKind` fallback `"photo"`, `createdAt.toISOString()`, null optional fields preserved); `listMedia` ordered by `takenAt` desc then `createdAt` desc; `createMedia` inserts trimmed caption/location or null, optional fields default null, returns mapped row; `findMediaForDeletion` selects `id`, `pathname`, `posterPathname`; `deleteMediaRow` deletes by id.
- Add scripts: `"db:generate": "drizzle-kit generate"`, `"db:migrate": "tsx scripts/migrate.ts"`. Run `pnpm db:generate` to create the initial SQL migration in `drizzle/`.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test -- tests/media-store.test.ts && pnpm exec tsc --noEmit`
Expected: PASS and no type errors.

- [ ] **Step 5: Commit**

```bash
git add db/schema.ts db/index.ts drizzle.config.ts scripts/migrate.ts lib/media-store.ts tests/media-store.test.ts drizzle package.json pnpm-lock.yaml
git commit -m "add media schema, migrations, and store"
```

---

### Task 3: Admin authentication library and auth routes

**Files:**
- Create: `lib/auth.ts`
- Create: `app/api/admin/login/route.ts`
- Create: `app/api/admin/logout/route.ts`
- Create: `app/api/admin/session/route.ts`
- Test: `tests/auth.test.ts`
- Test: `tests/admin-routes.test.ts`

**Interfaces:**
- Consumes: Web `Request`/`Response`, `next/server` `NextResponse`.
- Produces:
  - `const ADMIN_COOKIE_NAME = "lcf_admin"`
  - `const ADMIN_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7`
  - `verifyAdminSecret(input: string | null | undefined, secret: string | undefined): boolean`
  - `createAdminSessionToken(secret: string, nowMs?: number): string`
  - `verifyAdminSessionToken(token: string | null | undefined, secret: string | undefined, nowMs?: number): boolean`
  - `readRequestCookie(request: Request, name: string): string | undefined`
  - `isAdminRequest(request: Request, secret: string | undefined, nowMs?: number): boolean`

- [ ] **Step 1: Write failing auth tests**

Create `tests/auth.test.ts` with these cases:
- `createAdminSessionToken("s3cret", 1_000)` then `verifyAdminSessionToken(token, "s3cret", 1_000)` is `true`.
- Tampering with the signature or payload returns `false`; another secret returns `false`.
- Expiry: token created at `1_000` is valid at `1_000 + ADMIN_SESSION_MAX_AGE_SECONDS * 1000 - 1` and false at `+ 1000`.
- Missing/empty secret or token returns `false`.
- `readRequestCookie(new Request("http://x", { headers: { cookie: "a=1; lcf_admin=token; b=2" } }), "lcf_admin")` returns `"token"`.
- `isAdminRequest` is true with a valid cookie header and false when absent or invalid.

- [ ] **Step 2: Write failing route tests**

Create `tests/admin-routes.test.ts` using `vi.stubEnv("ADMIN_SECRET", "test-secret")` and resetting env in `afterEach`. Call `POST` from `@/app/api/admin/login/route`, `POST` from logout, and `GET` from session with plain `Request` objects:
- Login with wrong secret returns 401 and no `Set-Cookie`.
- Login with correct secret returns 200 and `Set-Cookie` containing `lcf_admin=`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=604800`.
- Logout returns 200 and a `Set-Cookie` that expires `lcf_admin`.
- Session returns `{ authenticated: false }` without cookie and `{ authenticated: true }` with a valid token cookie.

- [ ] **Step 3: Run tests and verify they fail**

Run: `pnpm test -- tests/auth.test.ts tests/admin-routes.test.ts`
Expected: FAIL because modules do not exist.

- [ ] **Step 4: Implement auth library and routes**

- `lib/auth.ts`: use `node:crypto` `createHmac`, `timingSafeEqual`. Token format `${expiresAt}.${signature}` where `signature` is base64url HMAC-SHA256 of `admin:${expiresAt}`; verify numeric expiry, not expired (`nowMs < expiresAt`), and timing-safe signature. `verifyAdminSecret` compares UTF-8 buffers with timing-safe equality and returns false if either is empty. Cookie parsing splits the `Cookie` header on `;` and matches exact trimmed name.
- Login route reads `await request.json()` defensively (`secret` string), verifies against `process.env.ADMIN_SECRET`, sets cookie on `NextResponse.json({ ok: true })` with `httpOnly: true`, `sameSite: "lax"`, `secure: process.env.NODE_ENV === "production"`, `path: "/"`, `maxAge: ADMIN_SESSION_MAX_AGE_SECONDS`.
- Logout route sets the same cookie to `""` with `maxAge: 0` and returns `{ ok: true }`.
- Session route returns `{ authenticated: isAdminRequest(request, process.env.ADMIN_SECRET) }`.

- [ ] **Step 5: Run tests and verify they pass**

Run: `pnpm test -- tests/auth.test.ts tests/admin-routes.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/auth.ts app/api/admin tests/auth.test.ts tests/admin-routes.test.ts
git commit -m "add admin auth and session routes"
```

---

### Task 4: Media API and upload token route

**Files:**
- Create: `app/api/upload/route.ts`
- Create: `app/api/media/route.ts`
- Create: `app/api/media/[id]/route.ts`
- Test: `tests/upload-route.test.ts`
- Test: `tests/media-routes.test.ts`

**Interfaces:**
- Consumes: `isAdminRequest` from `@/lib/auth`; `listMedia`, `createMedia`, `findMediaForDeletion`, `deleteMediaRow` from `@/lib/media-store`; `createMediaSchema`, `MAX_UPLOAD_BYTES` from `@/lib/media`; `handleUpload` from `@vercel/blob/client`; `del` from `@vercel/blob`.
- Produces:
  - `POST /api/upload` — 401 without admin cookie; otherwise returns `handleUpload` JSON with `allowedContentTypes: ["image/*", "video/*"]`, `maximumSizeInBytes: MAX_UPLOAD_BYTES`, `addRandomSuffix: true`.
  - `GET /api/media` — `200 { items: GalleryMedia[] }`.
  - `POST /api/media` — 401 unauthenticated; 400 malformed JSON or invalid schema; 201 `{ item }`.
  - `DELETE /api/media/[id]` — 401 unauthenticated; 404 missing; 500 if Blob delete fails (row kept); 204 on success after deleting blobs and row.

- [ ] **Step 1: Install dependency and write failing upload-route tests**

Run: `pnpm add @vercel/blob`

Create `tests/upload-route.test.ts` mocking `@vercel/blob/client`:
- `handleUpload` mock calls `await onBeforeGenerateToken("memories/test.jpg", null)` and returns `{ token: options, uploadUrl: "https://blob.example/upload" }`.
- Test without admin cookie: `POST` returns 401 and `handleUpload` not called.
- Test with valid cookie: `POST` returns 200; response `token.allowedContentTypes` equals `["image/*", "video/*"]`, `token.maximumSizeInBytes` equals `MAX_UPLOAD_BYTES`, `token.addRandomSuffix` is `true`.

- [ ] **Step 2: Write failing media-route tests**

Create `tests/media-routes.test.ts` mocking `@/lib/media-store` and `@vercel/blob` (`del`):
- `GET /api/media` returns mocked items with 200.
- `POST /api/media` without cookie returns 401 and `createMedia` not called.
- `POST /api/media` with valid cookie and `{ contentType: "application/pdf" }` and with oversized `size` and with `takenAt: "2026-02-30"` each return 400 and do not call `createMedia`.
- `POST /api/media` with valid photo metadata returns 201, calls `createMedia` with schema data, returns `{ item }`.
- `DELETE /api/media/[id]` without cookie returns 401.
- `DELETE` with valid cookie and missing id returns 404.
- `DELETE` with valid cookie for a video (`pathname: "memories/v.mp4"`, `posterPathname: "posters/v.jpg"`) returns 204, calls `del(["memories/v.mp4", "posters/v.jpg"])`, then `deleteMediaRow(id)`.
- When `del` rejects, `DELETE` returns 500 and `deleteMediaRow` is not called.

- [ ] **Step 3: Run tests and verify they fail**

Run: `pnpm test -- tests/upload-route.test.ts tests/media-routes.test.ts`
Expected: FAIL because route modules do not exist.

- [ ] **Step 4: Implement routes**

- `app/api/upload/route.ts`: guard `isAdminRequest(request, process.env.ADMIN_SECRET)` first; parse JSON body; call `handleUpload` with `onBeforeGenerateToken` returning the token options above and a no-op `onUploadCompleted`; catch errors and return 400 `{ error: message }`.
- `app/api/media/route.ts`: `GET` calls `listMedia()` and returns `Response.json({ items })`; `POST` guards admin, parses JSON in try/catch, runs `createMediaSchema.safeParse`, returns 400 on failure, else `createMedia(parsed.data)` as 201.
- `app/api/media/[id]/route.ts`: `DELETE` guards admin, awaits `params`, finds record, gathers non-null `[pathname, posterPathname]`, calls `del(paths)` inside try/catch (500 and return on failure), then `deleteMediaRow(id)`, returns `new Response(null, { status: 204 })`. No `runtime` segment export (cacheComponents requires Node runtime).

- [ ] **Step 5: Run tests and verify they pass**

Run: `pnpm test -- tests/upload-route.test.ts tests/media-routes.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add app/api/upload app/api/media tests/upload-route.test.ts tests/media-routes.test.ts package.json pnpm-lock.yaml
git commit -m "add media API and blob upload authorization"
```

---

### Task 5: Wire the gallery to database data

**Files:**
- Modify: `app/gallery.tsx`
- Modify: `app/page.tsx`
- Modify: `next.config.ts`
- Delete: `app/gallery-data.ts`
- Delete: `public/demo/`
- Test: `tests/gallery.test.tsx`
- Test: `tests/theme-switcher.test.tsx`

**Interfaces:**
- Consumes: `GalleryMedia`, `groupMediaByDate`, `formatLocationLabel`, `formatDuration` from `@/lib/media`; `listMedia` from `@/lib/media-store`; `connection` from `next/server`.
- Produces: `Gallery({ items }: { items: GalleryMedia[] })` client component; async `GalleryContent()` server component in `app/page.tsx` that awaits `connection()` then `listMedia()`.

- [ ] **Step 1: Write failing gallery component tests**

Create `tests/gallery.test.tsx` with `// @vitest-environment jsdom` and a fixture of two dates (`2026-08-14` with locations `Albert Dock` + `Pier Head` and a photo, video with poster, video without poster, caption `<script>alert(1)</script>`; `2026-06-21` at `Sefton Park` with a photo):
- Newest date (14 Aug 2026) is active by default; its caption is visible and the older date's caption is not.
- Pivot for 14 Aug includes `Albert Dock · Pier Head`; pivot for a date with only null locations renders date and count without `·`.
- Clicking `21 Jun 2026` pivot shows `Sefton Park` heading and its item.
- Clicking a card opens the lightbox dialog; Next moves to the second item; `Escape` closes it.
- Video with `posterUrl: null` renders without an `<img>` for its caption; a photo with `width: null, height: null` still gets a `4 / 3` aspect ratio; the caption `<script>alert(1)</script>` renders as literal text and `document.querySelector("script")` is null.

Create `tests/theme-switcher.test.tsx` with jsdom: reset `documentElement.dataset.theme = "black"` and `localStorage`; clicking `"Pastel pink theme"` sets dataset and `localStorage.getItem("lcf-theme")` to `"pink"`; rendering with dataset/localStorage `"yellow"` marks `"Pastel yellow theme"` pressed after effects.

- [ ] **Step 2: Run tests and verify they fail**

Run: `pnpm test -- tests/gallery.test.tsx tests/theme-switcher.test.tsx`
Expected: FAIL because `Gallery` still expects the spike `Memory` shape and uses sample captions/locations.

- [ ] **Step 3: Update gallery component, page, and image config**

- `app/gallery.tsx`: import `GalleryMedia` and helpers from `@/lib/media`; derive `groups = useMemo(() => groupMediaByDate(items), [items])`; keep `activeDate`/`openIndex` state; ensure selected group falls back to `groups[0]`; pivot label uses `formatLocationLabel(group.locations)` and omits `·` when empty; cards use `memory.url`, `memory.posterUrl`, `memory.caption ?? "Memory"`, duration via `formatDuration(memory.durationSeconds)`, and aspect ratio `${width} / ${height}` falling back to `4 / 3` when either dimension is null; video without `posterUrl` renders a themed gradient tile with play icon instead of `next/image`; lightbox image uses `memory.url`, video uses `memory.url`/`memory.posterUrl`; location text uses `memory.location` when present. Keep themes, timeline, masonry, lightbox keyboard/scroll behavior.
- `app/page.tsx`: remove sample `memories` import; static header/footer stay outside; render `<Suspense fallback={<GallerySkeleton />}><GalleryContent /></Suspense>`; `GalleryContent` is async, calls `await connection()` then `const items = await listMedia()`, computes photo/video counts, renders hero + `<Gallery items={items} />`; `GallerySkeleton` renders simple pulse blocks with theme tokens.
- `next.config.ts`: add `images: { remotePatterns: [{ protocol: "https", hostname: "*.public.blob.vercel-storage.com" }] }`.
- Run: `rm -rf app/gallery-data.ts public/demo`.

- [ ] **Step 4: Run tests and verify they pass**

Run: `pnpm test -- tests/gallery.test.tsx tests/theme-switcher.test.tsx && pnpm exec tsc --noEmit`
Expected: PASS and no type errors.

- [ ] **Step 5: Commit**

```bash
git add app/gallery.tsx app/page.tsx next.config.ts tests/gallery.test.tsx tests/theme-switcher.test.tsx
git rm app/gallery-data.ts public/demo/*
git commit -m "wire gallery to database media"
```

---

### Task 6: Admin UI with batch upload, video capture fallback, and delete

**Files:**
- Create: `app/admin/admin-client.tsx`
- Create: `app/admin/capture-video-poster.ts`
- Modify: `app/admin/page.tsx`
- Test: `tests/admin-client.test.tsx`

**Interfaces:**
- Consumes: `upload` from `@vercel/blob/client`; `GalleryMedia`, `CreateMediaInput` from `@/lib/media`; auth/media endpoints from Tasks 3–4.
- Produces:
  - `type VideoMetadata = { posterBlob: Blob | null; width: number | null; height: number | null; durationSeconds: number | null }`
  - `captureVideoMetadata(file: File): Promise<VideoMetadata>` (always resolves; returns all-null metadata on any failure)
  - `AdminClient(): React.JSX.Element`

- [ ] **Step 1: Write failing admin client tests**

Create `tests/admin-client.test.tsx` with jsdom, mocking `@vercel/blob/client` (`upload`) and `@/app/admin/capture-video-poster` (`captureVideoMetadata`), and stubbing global `fetch` with a sequence router. Tests:
- Unauthenticated session shows the login form; submitting wrong secret shows an error and stays locked; submitting the correct secret switches to the upload panel.
- Authenticated state loads `/api/media` and shows existing media with delete buttons.
- Selecting two photo files, entering batch `Location` `"Albert Dock"` and `Memory date` `"2026-08-14"` with per-file captions, and submitting: `upload` is called twice with `access: "public"`, `handleUploadUrl: "/api/upload"`, and each file; both `POST /api/media` bodies share `takenAt: "2026-08-14"`/`location: "Albert Dock"` and carry their own captions/content types/sizes.
- Uploading a video when `captureVideoMetadata` resolves all-null: video upload still happens, metadata POST succeeds with `posterUrl`/`posterPathname` null or absent and `durationSeconds: null`, and only one `upload` call is made.
- Clicking delete calls `DELETE /api/media/<id>` and removes the item from the list.

- [ ] **Step 2: Run tests and verify they fail**

Run: `pnpm test -- tests/admin-client.test.tsx`
Expected: FAIL because admin client does not exist.

- [ ] **Step 3: Implement capture helper and admin client**

- `app/admin/capture-video-poster.ts`: create a temporary `<video>` with `URL.createObjectURL(file)`, `muted`, `playsInline`, `preload="metadata"`; wait for `loadeddata` (5-second timeout, reject on `error`); read `videoWidth`, `videoHeight`, finite `duration`; seek to `Math.min(0.1, duration / 2)` and wait for `seeked`; draw to canvas at video dimensions; `canvas.toBlob("image/jpeg", 0.8)`; revoke object URL/remove element in `finally`; catch everything and return all-null metadata.
- `app/admin/admin-client.tsx`: client component using theme tokens and handwritten classes. On mount `GET /api/admin/session`; checking state → login form (`Admin secret` input, `Sign in`) or ready state. Login posts `{ secret }` to `/api/admin/login`; 401 shows `"Incorrect secret"`. Ready state loads `GET /api/media`, shows `Log out` (POST `/api/admin/logout`), upload form with `Memory date` (default today `YYYY-MM-DD`), `Location`, file input with `accept="image/*,video/*" multiple`, selected file rows with per-file `Caption for <name>` inputs, and `Upload N files`. On submit process files sequentially: optionally call `captureVideoMetadata` for videos; choose pathnames `memories/${crypto.randomUUID()}-${sanitize(file.name)}` and `posters/${crypto.randomUUID()}.jpg`; call `upload(pathname, file, { access: "public", handleUploadUrl: "/api/upload", contentType: file.type, onUploadProgress })`; upload poster if present; POST `/api/media` with `blobUrl`, `pathname`, `contentType`, `size`, `width`, `height`, `caption` (per-file), `location` (batch), `takenAt` (batch), `posterUrl`, `posterPathname`, `durationSeconds`; append returned item to list; show per-file status/progress and errors without stopping other files. Delete button calls `DELETE /api/media/${item.id}` and removes on success.
- `app/admin/page.tsx`: render header link back to gallery and `<AdminClient />` in the existing themed shell.

- [ ] **Step 4: Run tests and verify they pass**

Run: `pnpm test -- tests/admin-client.test.tsx && pnpm exec tsc --noEmit`
Expected: PASS and no type errors.

- [ ] **Step 5: Manual browser check**

Run `pnpm dev`, visit `http://localhost:3000/admin`, sign in with local `ADMIN_SECRET`, upload a small photo and a short video, confirm the timeline shows the day/media and delete removes it. Record results in the commit message if anything needed adjustment.

- [ ] **Step 6: Commit**

```bash
git add app/admin tests/admin-client.test.tsx
git commit -m "add admin upload and delete UI"
```

---

### Task 7: Setup docs, environment example, and deployment verification

**Files:**
- Create: `.env.example`
- Modify: `.gitignore`
- Modify: `README.md`
- Modify: `package.json` (if needed for scripts)

**Interfaces:**
- Consumes: all previous tasks.
- Produces: documented local setup and Vercel deployment steps; verified lint/test/typecheck/build.

- [ ] **Step 1: Add environment example and README**

- `.gitignore`: add `!.env.example` after `.env*` so the example is tracked.
- `.env.example`:
  ```
  BLOB_READ_WRITE_TOKEN=vercel_blob_rw_replace_me
  DATABASE_URL=postgresql://user:password@host/db?sslmode=require
  ADMIN_SECRET=generate-a-long-random-string
  ```
- `README.md`: replace boilerplate with:
  - Project overview (public gallery, owner-only admin at `/admin`, four themes, date timeline).
  - Local setup: `pnpm install`, copy `.env.example` to `.env.local`, fill Vercel Blob token / Neon `DATABASE_URL` / `ADMIN_SECRET`, run `pnpm db:migrate`, `pnpm dev`.
  - Scripts: `pnpm dev`, `pnpm build`, `pnpm lint`, `pnpm test`, `pnpm exec tsc --noEmit`, `pnpm db:generate`, `pnpm db:migrate`.
  - Vercel deployment: import repo in Vercel, create/connect a Blob store and Neon Postgres via Marketplace (env vars), add `ADMIN_SECRET` in Project Settings, run `pnpm db:migrate` with the production `DATABASE_URL`, deploy `vercel --prod` or merge the PR. Note `ADMIN_SECRET` rotation invalidates existing admin sessions.
  - Security notes: only admin cookie can mutate; media uploaded via direct Blob client uploads with 100 MB cap.

- [ ] **Step 2: Run full verification**

Run:
```bash
pnpm lint
pnpm test
pnpm exec tsc --noEmit
pnpm build
```
Expected: all pass. If `pnpm build` needs env, create a temporary `.env.local` with placeholder values (never commit it); the Suspense/`connection()` boundary should keep DB queries out of build time.

- [ ] **Step 3: Prepare Vercel deployment handoff**

If the Vercel CLI is authenticated for the owner's account and they have approved provisioning, connect Blob + Neon, set env vars, run the production migration, and deploy; otherwise post the exact README steps and ask the owner to finish connecting the marketplace resources. Verify the deployed `/` loads, theme switching persists after reload, `/admin` login works, and a test memory upload/delete succeeds.

- [ ] **Step 4: Commit**

```bash
git add .env.example .gitignore README.md package.json
git commit -m "document setup and Vercel deployment"
```

---

## Self-review notes

- Spec coverage: public gallery, themes/fonts, timeline pivots/grouping, admin cookie auth, Blob uploads, Neon+Drizzle metadata, video poster fallback, delete cleanup, setup/deployment docs all map to Tasks 1–7.
- Review Focus tests: #1 in Tasks 5 & 6; #2 in Task 1 & 5; #3 in Tasks 1, 4 & 5; #4 in Tasks 3 & 4; #5 in Task 4.
- Types: `GalleryMedia`/`CreateMediaInput` defined in Task 1 are reused verbatim by Tasks 2, 4, 5, and 6; route paths and cookie name match Tasks 3–6.
