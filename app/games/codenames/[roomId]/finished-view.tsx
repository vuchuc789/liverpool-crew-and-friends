"use client";

import type { JSX } from "react";
import type {
  CodenamesAction,
  RoomSnapshot,
  Team,
} from "@/lib/codenames/types";
import { colorClass } from "./playing-view";

type FinishedViewProps = {
  snapshot: RoomSnapshot;
  onAction: (action: CodenamesAction) => void;
  onLeave: () => void;
  disabled: boolean;
};

function teamLabel(team: Team | null): string {
  if (team === "red") return "Red";
  if (team === "blue") return "Blue";
  return "No";
}

export function FinishedView({
  snapshot,
  onAction,
  onLeave,
  disabled,
}: FinishedViewProps): JSX.Element {
  const game = snapshot.game;
  const winner = game?.winnerTeam ?? null;

  return (
    <div className="space-y-6">
      <section
        aria-label="Winner"
        className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-card p-6"
      >
        <div>
          <p className="text-[11px] font-medium tracking-[0.18em] text-muted uppercase">
            Game finished
          </p>
          <h2 className="font-display text-4xl leading-none text-ink">
            {winner === null
              ? "Game finished"
              : `${teamLabel(winner)} team wins!`}
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction({ type: "play_again" })}
            className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
          >
            Play again
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="rounded-full border border-line bg-card px-4 py-2 text-sm font-medium text-ink transition hover:border-accent"
          >
            Leave room
          </button>
        </div>
      </section>

      <section
        aria-label="Board"
        className="space-y-3 rounded-2xl border border-line bg-card p-4"
      >
        <div className="grid grid-cols-5 gap-2">
          {(game?.cards ?? []).map((card) => (
            <div
              key={card.position}
              data-position={card.position}
              data-color={card.color ?? undefined}
              className={`flex min-h-20 flex-col items-center justify-center rounded-xl border px-1 py-2 text-center text-xs font-semibold uppercase tracking-wide sm:min-h-24 sm:text-sm ${colorClass(
                card.color,
              )}`}
            >
              {card.word ?? "—"}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
