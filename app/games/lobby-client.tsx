"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type JSX } from "react";
import type { RoomSummary, Team } from "@/lib/codenames/types";

async function readError(response: Response, fallback: string) {
  try {
    const data: unknown = await response.json();
    if (
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof (data as { error?: unknown }).error === "string"
    ) {
      return (data as { error: string }).error;
    }
  } catch {
    // Ignore parse errors and use the fallback message.
  }
  return fallback;
}

type RoomsResponse = {
  rooms?: RoomSummary[];
  currentRoomId?: string | null;
  currentRoomHasLeft?: boolean;
};

export function LobbyClient(): JSX.Element {
  const router = useRouter();
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [currentRoomId, setCurrentRoomId] = useState<string | null>(null);
  const [currentRoomHasLeft, setCurrentRoomHasLeft] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [teamPickerRoomId, setTeamPickerRoomId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadRooms() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/codenames/rooms");
        if (!response.ok) {
          throw new Error(await readError(response, "Failed to load rooms"));
        }
        const data = (await response.json()) as RoomsResponse;
        if (!cancelled) {
          setRooms(Array.isArray(data.rooms) ? data.rooms : []);
          setCurrentRoomId(
            typeof data.currentRoomId === "string" ? data.currentRoomId : null,
          );
          setCurrentRoomHasLeft(data.currentRoomHasLeft === true);
        }
      } catch (caught) {
        if (!cancelled) {
          setError(
            caught instanceof Error ? caught.message : "Failed to load rooms",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadRooms();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCreate() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/codenames/rooms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!response.ok) {
        throw new Error(await readError(response, "Failed to create room"));
      }
      const data = (await response.json()) as { roomId?: unknown };
      if (typeof data.roomId !== "string" || !data.roomId) {
        throw new Error("Room response was missing a room id");
      }
      router.push(`/games/codenames/${data.roomId}`);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Failed to create room",
      );
      setBusy(false);
    }
  }

  async function joinRoom(roomId: string, team?: Team) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/codenames/rooms/${encodeURIComponent(roomId)}/join`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(team ? { team } : {}),
        },
      );
      if (!response.ok) {
        throw new Error(await readError(response, "Failed to join room"));
      }
      setTeamPickerRoomId(null);
      router.push(`/games/codenames/${roomId}`);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Failed to join room",
      );
      setBusy(false);
    }
  }

  function handleJoinClick(room: RoomSummary) {
    if (room.id === currentRoomId) {
      return;
    }
    if (room.status === "playing") {
      setTeamPickerRoomId(room.id);
      return;
    }
    void joinRoom(room.id);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-3xl leading-none text-ink">
            Codenames
          </h2>
          <p className="mt-1 text-sm text-muted">
            Create a room or join an open table.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleCreate()}
          className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
        >
          Create room
        </button>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-accent">
          {error}
        </p>
      ) : null}

      {currentRoomId ? (
        currentRoomHasLeft ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void joinRoom(currentRoomId)}
            className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-4 py-2 text-sm font-medium text-ink transition hover:border-accent disabled:opacity-60"
          >
            Rejoin current room
          </button>
        ) : (
          <Link
            href={`/games/codenames/${currentRoomId}`}
            className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-4 py-2 text-sm font-medium text-ink transition hover:border-accent"
          >
            Rejoin current room
          </Link>
        )
      ) : null}

      {loading ? (
        <p role="status" className="text-sm text-muted">
          Loading rooms…
        </p>
      ) : null}

      {!loading && !error && rooms.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-5 py-10 text-center text-sm text-muted">
          No open rooms yet.
        </p>
      ) : null}

      <ul className="space-y-3">
        {rooms.map((room) => {
          const spotsLeft = Math.max(0, room.maxPlayers - room.playerCount);
          const full = spotsLeft === 0;
          const isCurrentRoom = room.id === currentRoomId;
          const pickingTeam = teamPickerRoomId === room.id;
          return (
            <li
              key={room.id}
              className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-medium text-ink">
                    Room {room.id}
                  </p>
                  <span className="rounded-full bg-pill px-2 py-0.5 text-[10px] font-semibold tracking-wide text-muted uppercase">
                    {room.status}
                  </span>
                </div>
                <p className="text-xs text-muted">
                  {room.playerCount}/{room.maxPlayers} players
                </p>
                <p className="text-xs text-muted">
                  {full ? "Room is full" : `${spotsLeft} spots left`}
                </p>
              </div>

              {pickingTeam ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted">Choose a team:</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void joinRoom(room.id, "red")}
                    className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
                  >
                    Red
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void joinRoom(room.id, "blue")}
                    className="rounded-full border border-line bg-pill px-4 py-2 text-sm font-semibold text-ink transition hover:border-accent disabled:opacity-60"
                  >
                    Blue
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setTeamPickerRoomId(null)}
                    className="rounded-full px-3 py-2 text-sm text-muted transition hover:text-ink disabled:opacity-60"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy || full || isCurrentRoom}
                  onClick={() => handleJoinClick(room)}
                  className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
                >
                  Join
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
