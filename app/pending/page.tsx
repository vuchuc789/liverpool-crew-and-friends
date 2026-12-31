import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { SignOutButton } from "@/app/sign-out-button";
import { requireUser } from "@/lib/authz";

export const instant = false;

export default async function PendingPage() {
  await connection();
  const user = await requireUser();
  if (user.role !== "guest") {
    redirect("/");
  }

  return (
    <div className="relative flex min-h-full flex-1 items-center justify-center overflow-hidden px-4 py-16">
      <div
        aria-hidden
        className="theme-glow pointer-events-none absolute inset-x-0 top-0 -z-0 h-[520px]"
      />
      <main className="relative z-10 w-full max-w-md">
        <div className="rounded-3xl border border-line bg-card/80 p-8 shadow-sm backdrop-blur-xl sm:p-10">
          <span className="flex size-10 items-center justify-center rounded-xl bg-accent font-display text-xl leading-none text-accent-ink">
            LC
          </span>
          <p className="mt-6 text-[11px] font-medium tracking-[0.18em] text-muted uppercase">
            Access pending
          </p>
          <h1 className="mt-2 font-display text-5xl leading-none tracking-tight text-ink">
            Waiting for access
          </h1>
          <p className="mt-4 break-all text-sm text-muted">{user.email}</p>
          <Link
            href="/profile"
            className="mt-2 inline-block text-sm text-accent underline underline-offset-2 transition hover:opacity-80"
          >
            Set a nickname
          </Link>
          <p className="mt-3 text-base leading-relaxed text-muted">
            Your account is waiting for access. Contact the admin to be added as
            a member.
          </p>
          <div className="mt-8">
            <SignOutButton />
          </div>
        </div>
      </main>
    </div>
  );
}
