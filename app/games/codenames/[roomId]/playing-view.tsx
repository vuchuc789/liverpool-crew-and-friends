"use client";

import { useState, type FormEvent, type JSX } from "react";
import type {
  CardColor,
  CodenamesAction,
  RoomSnapshot,
  Team,
} from "@/lib/codenames/types";

type PlayingViewProps = {
  snapshot: RoomSnapshot;
  onAction: (action: CodenamesAction) => void;
  onLeave: () => void;
  disabled: boolean;
};

export function colorClass(color: CardColor | null | undefined): string {
  switch (color) {
    case "red":
      return "border-red-700 bg-red-600 text-white";
    case "blue":
      return "border-blue-700 bg-blue-600 text-white";
    case "neutral":
      return "border-stone-500 bg-stone-400 text-stone-950";
    case "black":
      return "border-zinc-700 bg-zinc-950 text-white";
    default:
      return "border-line bg-card text-ink";
  }
}

function teamLabel(team: Team | null): string {
  if (team === "red") return "Red";
  if (team === "blue") return "Blue";
  return "No team";
}

export function PlayingView({
  snapshot,
  onAction,
  onLeave,
  disabled,
}: PlayingViewProps): JSX.Element {
  const [clueWord, setClueWord] = useState("");
  const [clueNumber, setClueNumber] = useState("1");

  const game = snapshot.game;
  const activeTeam = game?.activeTeam ?? null;
  const isSpymaster = snapshot.you.isSpymaster;
  const isActiveSpymaster = isSpymaster && snapshot.you.team === activeTeam;
  const isActiveGuesser =
    !isSpymaster && snapshot.you.team === activeTeam;
  const isWaitingTeam =
    activeTeam !== null && snapshot.you.team !== activeTeam;

  if (!game) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted">No game in progress.</p>
        <button
          type="button"
          onClick={onLeave}
          className="rounded-full border border-line bg-card px-4 py-2 text-sm font-medium text-ink transition hover:border-accent"
        >
          Leave room
        </button>
      </div>
    );
  }

  const agreedNames = game.agreedUserIds
    .map(
      (userId) =>
        snapshot.players.find((player) => player.userId === userId)
          ?.displayName ?? userId,
    )
    .join(", ");

  function handleClueSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const word = clueWord.trim();
    if (!word) return;
    onAction({ type: "submit_clue", word, number: Number(clueNumber) });
  }

  return (
    <div className="space-y-6">
      <section
        aria-label="Game status"
        className="space-y-2 rounded-2xl border border-line bg-card p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-3xl leading-none text-ink">
            Active team: {teamLabel(activeTeam)}
          </h2>
          <button
            type="button"
            onClick={onLeave}
            className="rounded-full border border-line bg-card px-4 py-2 text-sm font-medium text-ink transition hover:border-accent"
          >
            Leave room
          </button>
        </div>
        {game.clueWord !== null ? (
          <p className="text-lg text-ink">
            Clue: <strong>{game.clueWord}</strong>{" "}
            {game.clueNumber !== null ? game.clueNumber : ""}
          </p>
        ) : (
          <p className="text-sm text-muted">No clue yet.</p>
        )}
        {game.clueWord !== null && game.clueNumber !== null ? (
          <p className="text-sm text-muted">
            Guesses used: {game.guessesUsed} of {game.clueNumber + 1}
          </p>
        ) : null}
        {isWaitingTeam ? (
          <p className="text-sm text-muted">
            Waiting for {teamLabel(activeTeam)} team to guess.
          </p>
        ) : null}
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section aria-label="Board" className="space-y-3">
          <div className="grid grid-cols-5 gap-2">
            {game.cards.map((card) => {
              const color =
                card.revealed || isSpymaster ? card.color : null;
              const selected = game.selectedPosition === card.position;
              const selectable = isActiveGuesser && !card.revealed;
              const className = `flex min-h-20 flex-col items-center justify-center rounded-xl border px-1 py-2 text-center text-xs font-semibold uppercase tracking-wide transition sm:min-h-24 sm:text-sm ${colorClass(
                color,
              )} ${selected ? "ring-2 ring-accent ring-offset-2 ring-offset-page" : ""}`;

              if (selectable) {
                return (
                  <button
                    key={card.position}
                    type="button"
                    data-position={card.position}
                    data-color={color ?? undefined}
                    data-selected={selected ? "true" : undefined}
                    aria-pressed={selected}
                    disabled={disabled}
                    onClick={() =>
                      onAction({
                        type: "select_card",
                        position: card.position,
                      })
                    }
                    className={className}
                  >
                    {card.word ?? "—"}
                  </button>
                );
              }

              return (
                <div
                  key={card.position}
                  data-position={card.position}
                  data-color={color ?? undefined}
                  data-selected={selected ? "true" : undefined}
                  className={className}
                >
                  {card.word ?? "—"}
                </div>
              );
            })}
          </div>
        </section>

        <aside className="space-y-4">
          {isActiveSpymaster && game.clueWord === null ? (
            <form
              onSubmit={handleClueSubmit}
              className="space-y-3 rounded-2xl border border-line bg-card p-4"
            >
              <h3 className="font-display text-2xl leading-none text-ink">
                Give a clue
              </h3>
              <div className="space-y-1">
                <label
                  htmlFor="codenames-clue-word"
                  className="block text-xs font-medium text-muted"
                >
                  Clue word
                </label>
                <input
                  id="codenames-clue-word"
                  value={clueWord}
                  onChange={(event) => setClueWord(event.target.value)}
                  className="w-full rounded-xl border border-line bg-page px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="codenames-clue-number"
                  className="block text-xs font-medium text-muted"
                >
                  Clue number
                </label>
                <select
                  id="codenames-clue-number"
                  value={clueNumber}
                  onChange={(event) => setClueNumber(event.target.value)}
                  className="w-full rounded-xl border border-line bg-page px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {Array.from({ length: 9 }, (_, index) => index + 1).map(
                    (number) => (
                      <option key={number} value={number}>
                        {number}
                      </option>
                    ),
                  )}
                </select>
              </div>
              <button
                type="submit"
                disabled={disabled || clueWord.trim().length === 0}
                className="w-full rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
              >
                Submit clue
              </button>
            </form>
          ) : null}

          {isActiveSpymaster && game.clueWord !== null ? (
            <div className="space-y-3 rounded-2xl border border-line bg-card p-4">
              <h3 className="font-display text-2xl leading-none text-ink">
                Reveal guess
              </h3>
              <button
                type="button"
                disabled={disabled || !game.canReveal}
                onClick={() => onAction({ type: "reveal" })}
                className="w-full rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
              >
                Reveal
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onAction({ type: "finish_turn" })}
                className="w-full rounded-full border border-line bg-pill px-4 py-2 text-sm font-semibold text-ink transition hover:border-accent disabled:opacity-60"
              >
                Finish turn
              </button>
            </div>
          ) : null}

          {isActiveGuesser ? (
            <div className="space-y-3 rounded-2xl border border-line bg-card p-4">
              <h3 className="font-display text-2xl leading-none text-ink">
                Your team&apos;s guess
              </h3>
              {game.selectedPosition !== null ? (
                <button
                  type="button"
                  disabled={disabled || snapshot.you.agreed}
                  onClick={() => onAction({ type: "agree" })}
                  className="w-full rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
                >
                  Agree
                </button>
              ) : (
                <p className="text-sm text-muted">
                  Select a face-down card to agree on a guess.
                </p>
              )}
              {agreedNames.length > 0 ? (
                <p className="text-sm text-muted">Agreed: {agreedNames}</p>
              ) : null}
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            {(["red", "blue"] as const).map((team) => {
              const players = snapshot.players.filter(
                (player) => !player.hasLeft && player.team === team,
              );
              return (
                <section
                  key={team}
                  aria-label={`${teamLabel(team)} players`}
                  className={`space-y-1 rounded-2xl border p-3 ${
                    activeTeam === team
                      ? "border-accent bg-card"
                      : "border-line bg-card/60"
                  }`}
                >
                  <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">
                    {teamLabel(team)} team
                  </h3>
                  <ul className="space-y-0.5 text-xs text-ink">
                    {players.map((player) => (
                      <li key={player.userId}>
                        {player.displayName}
                        {player.isSpymaster ? " (spymaster)" : ""}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}
