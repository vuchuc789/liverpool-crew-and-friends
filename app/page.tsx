import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { listMedia } from "@/lib/media-store";
import { Gallery } from "./gallery";
import { ThemeSwitcher } from "./theme-switcher";

function GallerySkeleton() {
  return (
    <div role="status" aria-label="Loading gallery" className="animate-pulse">
      <div className="mb-10 flex gap-8 overflow-hidden">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="flex min-w-[104px] flex-col items-center gap-3">
            <span className="size-[15px] rounded-full bg-line" />
            <span className="h-5 w-20 rounded-md bg-line" />
            <span className="h-3 w-16 rounded-md bg-line" />
          </div>
        ))}
      </div>
      <div className="mb-6 flex items-end justify-between gap-3">
        <div className="space-y-2">
          <span className="block h-3 w-28 rounded-md bg-line" />
          <span className="block h-9 w-48 rounded-md bg-line" />
        </div>
        <span className="h-4 w-20 rounded-md bg-line" />
      </div>
      <div className="columns-1 gap-4 sm:columns-2 lg:columns-3">
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <div
            key={index}
            className="mb-4 aspect-[4/3] w-full break-inside-avoid rounded-2xl border border-line bg-card"
          />
        ))}
      </div>
    </div>
  );
}

async function GalleryContent() {
  await connection();
  const items = await listMedia();
  const photoCount = items.filter((m) => m.type === "photo").length;
  const videoCount = items.filter((m) => m.type === "video").length;

  return (
    <>
      <section className="flex flex-col gap-8 py-12 sm:py-16 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-line bg-card/60 px-3 py-1 text-[11px] font-medium tracking-[0.18em] text-muted uppercase">
            <span className="size-1.5 rounded-full bg-accent" />
            Liverpool · Est. 2026
          </p>
          <h1 className="font-display text-6xl leading-[0.9] tracking-tight text-ink sm:text-7xl lg:text-8xl">
            Good times,
            <br />
            <span className="text-accent italic">kept close.</span>
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-muted">
            Photos and videos from the Liverpool crew — the nights out, the
            match days, the quiet Sunday afternoons, and everything in between.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3 lg:flex-col lg:items-end">
          <div className="flex gap-6 rounded-2xl border border-line bg-card/60 px-5 py-4">
            <div>
              <p className="font-display text-3xl leading-none text-ink">
                {photoCount}
              </p>
              <p className="mt-1 text-xs text-muted">Photos</p>
            </div>
            <div className="w-px bg-line" />
            <div>
              <p className="font-display text-3xl leading-none text-ink">
                {videoCount}
              </p>
              <p className="mt-1 text-xs text-muted">Videos</p>
            </div>
          </div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-3 text-sm font-semibold text-accent-ink transition hover:opacity-90"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-4"
              aria-hidden
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            Add a memory
          </Link>
        </div>
      </section>

      <Gallery items={items} />
    </>
  );
}

export default function Home() {
  return (
    <div className="relative flex min-h-dvh flex-1 flex-col overflow-hidden">
      <div
        aria-hidden
        className="theme-glow pointer-events-none absolute inset-x-0 top-0 -z-0 h-[520px]"
      />

      <header className="sticky top-0 z-40 border-b border-line bg-page/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-accent font-display text-lg leading-none text-accent-ink">
              LC
            </span>
            <span className="font-display text-xl leading-none text-ink">
              Liverpool Crew <span className="text-muted">&amp; Friends</span>
            </span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-4">
            <nav className="flex items-center gap-1 text-sm">
              <Link
                href="/"
                className="rounded-full bg-pill px-3 py-1.5 font-medium text-ink"
              >
                Gallery
              </Link>
              <span className="hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-muted sm:inline-flex">
                Games
                <span className="rounded-full bg-pill px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase">
                  Soon
                </span>
              </span>
              <Link
                href="/admin"
                className="rounded-full px-3 py-1.5 text-muted transition hover:text-ink"
              >
                Admin
              </Link>
            </nav>
            <ThemeSwitcher />
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-7xl flex-1 px-4 pb-20 sm:px-6 lg:px-8">
        <Suspense fallback={<GallerySkeleton />}>
          <GalleryContent />
        </Suspense>
      </main>

      <footer className="relative z-10 border-t border-line">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-2 px-4 py-8 text-xs text-muted sm:flex-row sm:px-6 lg:px-8">
          <span>Liverpool Crew &amp; Friends</span>
          <span>Made with love, slightly too many photos.</span>
        </div>
      </footer>
    </div>
  );
}
