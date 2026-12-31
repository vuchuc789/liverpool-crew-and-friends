import Link from "next/link";

export default function AdminPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center px-6 py-16">
      <Link href="/" className="mb-8 text-sm text-muted transition hover:text-ink">
        ← Back to gallery
      </Link>
      <p className="mb-3 text-[11px] font-medium tracking-[0.18em] text-muted uppercase">
        Admin
      </p>
      <h1 className="font-display text-5xl leading-none tracking-tight text-ink">
        Add a memory
      </h1>
      <p className="mt-3 text-lg leading-relaxed text-muted">
        The upload page is coming next. It will be protected by an admin secret
        and save photos and videos to Vercel Blob.
      </p>
      <div className="mt-8 rounded-2xl border border-dashed border-line bg-card/60 px-5 py-10 text-center text-sm text-muted">
        Upload UI placeholder
      </div>
    </main>
  );
}
