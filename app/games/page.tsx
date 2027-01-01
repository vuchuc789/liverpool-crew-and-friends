import { connection } from "next/server";
import { AppHeader } from "@/app/app-header";
import { requireMember } from "@/lib/authz";
import { LobbyClient } from "./lobby-client";

export const instant = false;

export default async function GamesPage() {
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
          Games
        </p>
        <h1 className="font-display text-5xl leading-none tracking-tight text-ink">
          Games
        </h1>
        <p className="mt-3 text-lg leading-relaxed text-muted">
          Play Codenames with the crew — pick a room or start a new one.
        </p>
        <div className="mt-8">
          <LobbyClient />
        </div>
      </main>
    </div>
  );
}
