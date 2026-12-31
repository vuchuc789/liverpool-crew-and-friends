import Link from "next/link";
import { connection } from "next/server";
import { AppHeader } from "@/app/app-header";
import { requireAdmin } from "@/lib/authz";
import { UsersClient } from "./users-client";

export const instant = false;

export default async function AdminUsersPage() {
  await connection();
  const user = await requireAdmin();

  return (
    <div className="relative min-h-full overflow-hidden">
      <div
        aria-hidden
        className="theme-glow pointer-events-none absolute inset-x-0 top-0 -z-0 h-[520px]"
      />
      <AppHeader user={user} />
      <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-col px-6 py-12 sm:py-16">
        <Link
          href="/manage"
          className="mb-8 text-sm text-muted transition hover:text-ink"
        >
          ← Back to manage
        </Link>
        <p className="mb-3 text-[11px] font-medium tracking-[0.18em] text-muted uppercase">
          Admin
        </p>
        <h1 className="font-display text-5xl leading-none tracking-tight text-ink">
          Manage members
        </h1>
        <p className="mt-3 text-lg leading-relaxed text-muted">
          Set who can upload memories and who can manage the crew.
        </p>
        <div className="mt-8">
          <UsersClient />
        </div>
      </main>
    </div>
  );
}
