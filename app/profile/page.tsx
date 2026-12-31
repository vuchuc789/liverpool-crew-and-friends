import Link from "next/link";
import { connection } from "next/server";
import { AppHeader } from "@/app/app-header";
import { requireUser } from "@/lib/authz";
import { ProfileClient } from "./profile-client";

export const instant = false;

export default async function ProfilePage() {
  await connection();
  const user = await requireUser();

  return (
    <div className="relative min-h-full overflow-hidden">
      <div
        aria-hidden
        className="theme-glow pointer-events-none absolute inset-x-0 top-0 -z-0 h-[520px]"
      />
      <AppHeader user={user} />
      <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-col px-6 py-12 sm:py-16">
        <Link
          href={user.role === "guest" ? "/pending" : "/"}
          className="mb-8 text-sm text-muted transition hover:text-ink"
        >
          {user.role === "guest" ? "← Back to pending" : "← Back to gallery"}
        </Link>
        <p className="mb-3 text-[11px] font-medium tracking-[0.18em] text-muted uppercase">
          Profile
        </p>
        <h1 className="font-display text-5xl leading-none tracking-tight text-ink">
          Nickname
        </h1>
        <p className="mt-3 text-lg leading-relaxed text-muted">
          Choose how your name appears in the gallery header.
        </p>
        <div className="mt-8">
          <ProfileClient initialNickname={user.nickname ?? ""} />
        </div>
      </main>
    </div>
  );
}
