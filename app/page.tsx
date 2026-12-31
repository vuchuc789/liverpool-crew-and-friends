import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppHeader } from "@/app/app-header";
import { requireMember } from "@/lib/authz";
import { listMedia } from "@/lib/media-store";
import { Gallery } from "./gallery";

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

export async function GalleryContent() {
  await connection();
  const user = await requireMember();
  const items = await listMedia();
  const photoCount = items.filter((m) => m.type === "photo").length;
  const videoCount = items.filter((m) => m.type === "video").length;

  return (
    <>
      <AppHeader user={user} />

      <main className="relative z-10 mx-auto w-full max-w-7xl flex-1 px-4 pb-20 sm:px-6 lg:px-8">
        <section className="flex flex-col gap-8 py-12 sm:py-16 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <h1 className="font-display text-6xl leading-[0.9] tracking-tight text-ink sm:text-7xl lg:text-8xl">
              Good times,
              <br />
              <span className="text-accent italic">kept close.</span>
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-muted">
              Photos and videos from the Liverpool crew — the nights out, the
              match days, the quiet Sunday afternoons, and everything in
              between.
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
              href="/manage"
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
      </main>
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

      <Suspense
        fallback={
          <main className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
            <GallerySkeleton />
          </main>
        }
      >
        <GalleryContent />
      </Suspense>

      <footer className="relative z-10 border-t border-line">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-2 px-4 py-8 text-xs text-muted sm:flex-row sm:px-6 lg:px-8">
          <span>Liverpool Crew &amp; Friends</span>
          <span>Made with love, slightly too many photos.</span>
        </div>
      </footer>
    </div>
  );
}
