"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type JSX } from "react";
import type { CodenamesAction, RoomSnapshot } from "@/lib/codenames/types";
import { FinishedView } from "./finished-view";
import { PlayingView } from "./playing-view";
import { useCodenamesSocket } from "./use-codenames-socket";
import { WaitingView } from "./waiting-view";

type CodenamesRoomClientProps = {
  roomId: string;
  initialSnapshot: RoomSnapshot;
};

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

export function CodenamesRoomClient({
  roomId,
  initialSnapshot,
}: CodenamesRoomClientProps): JSX.Element {
  const router = useRouter();
  const { snapshot, status, sendAction, error } = useCodenamesSocket(
    roomId,
    initialSnapshot,
  );
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const disabled = status !== "open";

  function handleAction(action: CodenamesAction) {
    sendAction(action);
  }

  async function handleLeave() {
    if (leaving) return;
    setLeaving(true);
    setLeaveError(null);
    try {
      const response = await fetch(
        `/api/codenames/rooms/${encodeURIComponent(roomId)}/leave`,
        { method: "POST" },
      );
      if (!response.ok) {
        throw new Error(await readError(response, "Failed to leave room"));
      }
      router.push("/games");
      router.refresh();
    } catch (caught) {
      setLeaveError(
        caught instanceof Error ? caught.message : "Failed to leave room",
      );
      setLeaving(false);
    }
  }

  function handleLeaveClick() {
    void handleLeave();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/games"
          className="text-sm text-muted transition hover:text-ink"
        >
          ← Back to games
        </Link>
        <span
          role="status"
          data-status={status}
          className="rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-muted"
        >
          Connection: {status}
        </span>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-accent/40 bg-accent/10 px-4 py-2 text-sm text-accent"
        >
          {error}
        </p>
      ) : null}
      {leaveError ? (
        <p
          role="alert"
          className="rounded-xl border border-accent/40 bg-accent/10 px-4 py-2 text-sm text-accent"
        >
          {leaveError}
        </p>
      ) : null}

      {snapshot.status === "waiting" ? (
        <WaitingView
          snapshot={snapshot}
          onAction={handleAction}
          onLeave={handleLeaveClick}
          disabled={disabled}
        />
      ) : snapshot.status === "playing" ? (
        <PlayingView
          snapshot={snapshot}
          onAction={handleAction}
          onLeave={handleLeaveClick}
          disabled={disabled}
        />
      ) : (
        <FinishedView
          snapshot={snapshot}
          onAction={handleAction}
          onLeave={handleLeaveClick}
          disabled={disabled}
        />
      )}
    </div>
  );
}
