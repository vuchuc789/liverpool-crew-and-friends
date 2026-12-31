import Link from "next/link";
import { Gallery } from "./gallery";
import { memories } from "./gallery-data";
import { ThemeSwitcher } from "./theme-switcher";

export default function Home() {
  const photoCount = memories.filter((m) => m.type === "photo").length;
  const videoCount = memories.filter((m) => m.type === "video").length;

  return (
    <div className="relative min-h-full overflow-hidden">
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

      <main className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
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

        <Gallery items={memories} />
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
