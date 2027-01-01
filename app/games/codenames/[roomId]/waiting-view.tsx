"use client";

import type { JSX } from "react";
import type {
  CodenamesAction,
  RoomSnapshot,
  Team,
} from "@/lib/codenames/types";
import { colorClass } from "./playing-view";

type WaitingViewProps = {
  snapshot: RoomSnapshot;
  onAction: (action: CodenamesAction) => void;
  onLeave: () => void;
  disabled: boolean;
};

function teamLabel(team: Team | null): string {
  if (team === "red") return "Red";
  if (team === "blue") return "Blue";
  return "Unassigned";
}

function TeamPanel({
  team,
  snapshot,
}: {
  team: Team;
  snapshot: RoomSnapshot;
}): JSX.Element {
  const players = snapshot.players.filter(
    (player) => !player.hasLeft && player.team === team,
  );
  const red = team === "red";

  return (
    <section
      aria-label={`${teamLabel(team)} team`}
      className={`space-y-3 rounded-2xl border p-5 ${
        red
          ? "border-red-600/50 bg-red-600/5"
          : "border-blue-600/50 bg-blue-600/5"
      }`}
    >
      <h2
        className={`font-display text-3xl leading-none ${
          red ? "text-red-600" : "text-blue-600"
        }`}
      >
        {teamLabel(team)} team
      </h2>
      {players.length === 0 ? (
        <p className="text-sm text-muted">No players yet.</p>
      ) : (
        <ul className="space-y-2">
          {players.map((player) => (
            <li
              key={player.userId}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-card px-3 py-2 text-sm text-ink"
            >
              <span className="font-medium">{player.displayName}</span>
              {player.isSelf ? (
                <span className="rounded-full bg-pill px-2 py-0.5 text-[10px] font-semibold tracking-wide text-muted uppercase">
                  You
                </span>
              ) : null}
              <span className="text-xs text-muted">
                {player.isSpymaster ? "Spymaster" : "Guesser"}
              </span>
              {player.isSpymaster ? (
                <span
                  className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${
                    player.isReady
                      ? "bg-accent text-accent-ink"
                      : "bg-pill text-muted"
                  }`}
                >
                  {player.isReady ? "Ready" : "Not ready"}
                </span>
              ) : null}
              {!player.online ? (
                <span className="text-[10px] text-muted uppercase">
                  Offline
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function WaitingView({
  snapshot,
  onAction,
  onLeave,
  disabled,
}: WaitingViewProps): JSX.Element {
  const isSpymaster = snapshot.you.isSpymaster;
  const game = snapshot.game;
  const cardsByPosition = new Map(
    (game?.cards ?? []).map((card) => [card.position, card]),
  );
  const occupiedByOther = snapshot.players.some(
    (player) =>
      !player.hasLeft &&
      !player.isSelf &&
      player.isSpymaster &&
      snapshot.you.team !== null &&
      player.team === snapshot.you.team,
  );
  const spymasterToggleDisabled =
    disabled ||
    snapshot.you.team === null ||
    (occupiedByOther && !isSpymaster);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <TeamPanel team="red" snapshot={snapshot} />
        <TeamPanel team="blue" snapshot={snapshot} />
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-card p-4">
        <span className="mr-1 text-xs font-semibold tracking-wide text-muted uppercase">
          Your team
        </span>
        {(["red", "blue"] as const).map((team) => {
          const selected = snapshot.you.team === team;
          return (
            <button
              key={team}
              type="button"
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => onAction({ type: "select_team", team })}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition disabled:opacity-60 ${
                team === "blue"
                  ? selected
                    ? "bg-blue-600 text-white"
                    : "border border-blue-600/60 text-blue-600 hover:bg-blue-600/10"
                  : selected
                    ? "bg-red-600 text-white"
                    : "border border-red-600/60 text-red-600 hover:bg-red-600/10"
              }`}
            >
              {teamLabel(team)}
            </button>
          );
        })}

        <button
          type="button"
          aria-pressed={isSpymaster}
          disabled={spymasterToggleDisabled}
          onClick={() =>
            onAction({
              type: "toggle_spymaster",
              enabled: !isSpymaster,
            })
          }
          className="rounded-full border border-line bg-pill px-4 py-2 text-sm font-medium text-ink transition hover:border-accent disabled:opacity-60"
        >
          Spymaster
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => onAction({ type: "randomize_teams" })}
          className="rounded-full border border-line bg-pill px-4 py-2 text-sm font-medium text-ink transition hover:border-accent disabled:opacity-60"
        >
          Randomize teams
        </button>

        <button
          type="button"
          aria-pressed={isSpymaster ? snapshot.you.isReady : undefined}
          disabled={disabled || !isSpymaster}
          onClick={() =>
            onAction({ type: "set_ready", ready: !snapshot.you.isReady })
          }
          className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
        >
          Ready
        </button>

        <button
          type="button"
          onClick={onLeave}
          className="ml-auto rounded-full border border-line bg-card px-4 py-2 text-sm font-medium text-ink transition hover:border-accent"
        >
          Leave room
        </button>
      </div>

      <section
        aria-label="Board"
        className="space-y-4 rounded-2xl border border-line bg-card p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl leading-none text-ink">
              Shared board
            </h2>
            <p className="mt-1 text-xs text-muted">
              {isSpymaster
                ? "Draw the words and map, then ready up."
                : "Words only until the game starts."}
            </p>
          </div>
          {isSpymaster ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onAction({ type: "draw_words" })}
                className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
              >
                Draw words
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onAction({ type: "draw_map" })}
                className="rounded-full border border-line bg-pill px-4 py-2 text-sm font-medium text-ink transition hover:border-accent disabled:opacity-60"
              >
                Draw map
              </button>
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-5 gap-2">
          {Array.from({ length: 25 }, (_, position) => {
            const card = cardsByPosition.get(position);
            const color = isSpymaster ? (card?.color ?? null) : null;
            return (
              <div
                key={position}
                data-position={position}
                data-color={color ?? undefined}
                className={`flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center text-xs font-semibold uppercase tracking-wide sm:min-h-24 sm:text-sm ${colorClass(
                  color,
                )}`}
              >
                <span>{card?.word ?? "—"}</span>
                {isSpymaster && card?.word ? (
                  <button
                    type="button"
                    aria-label={`Redraw word ${card.word}`}
                    disabled={disabled}
                    onClick={() =>
                      onAction({ type: "redraw_word", position })
                    }
                    className="rounded-full border border-current/40 px-2 py-0.5 text-[9px] font-medium tracking-wide uppercase transition hover:opacity-80 disabled:opacity-60"
                  >
                    Redraw
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
