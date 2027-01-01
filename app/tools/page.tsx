import Link from "next/link";
import { connection } from "next/server";
import { AppHeader } from "@/app/app-header";
import { requireMember } from "@/lib/authz";

export const instant = false;

export default async function ToolsPage() {
  await connection();
  const user = await requireMember();

  return (
    <div className="relative min-h-full overflow-hidden">
      <div
        aria-hidden
        className="theme-glow pointer-events-none absolute inset-x-0 top-0 -z-0 h-[520px]"
      />
      <AppHeader user={user} />
      <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-col px-6 py-12 sm:py-16">
        <p className="mb-3 text-[11px] font-medium tracking-[0.18em] text-muted uppercase">
          Tools
        </p>
        <h1 className="font-display text-5xl leading-none tracking-tight text-ink">
          Tools
        </h1>
        <p className="mt-3 text-lg leading-relaxed text-muted">
          Useful tools for the crew.
        </p>
        <div className="mt-8">
          <Link
            href="/tools/bill-splitter"
            aria-label="Bill splitter"
            className="flex flex-col gap-1 rounded-2xl border border-line bg-card p-4 transition hover:border-accent"
          >
            <span className="text-sm font-medium text-ink">Bill splitter</span>
            <span className="text-xs text-muted">
              Split shared costs evenly and settle up.
            </span>
          </Link>
        </div>
      </main>
    </div>
  );
}
