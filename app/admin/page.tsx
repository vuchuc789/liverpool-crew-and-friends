import Link from "next/link";
import { AdminClient } from "./admin-client";

export default function AdminPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col px-6 py-12 sm:py-16">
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
        Sign in with the admin secret to upload photos and videos, or remove
        memories from the gallery.
      </p>
      <div className="mt-8">
        <AdminClient />
      </div>
    </main>
  );
}
