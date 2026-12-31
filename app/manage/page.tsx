import Link from "next/link";
import { connection } from "next/server";
import { AppHeader } from "@/app/app-header";
import { requireMember } from "@/lib/authz";
import { ManageClient } from "./manage-client";

export const instant = false;

export default async function ManagePage() {
  await connection();
  const user = await requireMember();

  return (
    <div className="relative min-h-full overflow-hidden">
      <div
        aria-hidden
        className="theme-glow pointer-events-none absolute inset-x-0 top-0 -z-0 h-[520px]"
      />
      <AppHeader user={user} />
      <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-col px-6 py-12 sm:py-16">
        <Link
          href="/"
          className="mb-8 text-sm text-muted transition hover:text-ink"
        >
          ← Back to gallery
        </Link>
        <p className="mb-3 text-[11px] font-medium tracking-[0.18em] text-muted uppercase">
          Manage
        </p>
        <h1 className="font-display text-5xl leading-none tracking-tight text-ink">
          Add a memory
        </h1>
        <p className="mt-3 text-lg leading-relaxed text-muted">
          Upload photos and videos, or remove memories from the gallery.
        </p>
        <div className="mt-8">
          <ManageClient
            role={user.role === "admin" ? "admin" : "member"}
            userId={user.id}
          />
        </div>
      </main>
    </div>
  );
}
