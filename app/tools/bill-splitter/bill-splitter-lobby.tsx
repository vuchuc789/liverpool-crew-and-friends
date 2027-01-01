"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type JSX } from "react";
import type { BillSplitSummary } from "@/lib/bill-splitter/types";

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

type GroupsResponse = {
  groups?: BillSplitSummary[];
};

export function BillSplitterLobby(): JSX.Element {
  const router = useRouter();
  const [groups, setGroups] = useState<BillSplitSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadGroups() {
      setLoading(true);
      setLoadError(null);
      try {
        const response = await fetch("/api/bill-splitter/groups");
        if (!response.ok) {
          throw new Error(
            await readError(response, "Failed to load splits"),
          );
        }
        const data = (await response.json()) as GroupsResponse;
        if (!cancelled) {
          setGroups(Array.isArray(data.groups) ? data.groups : []);
        }
      } catch (caught) {
        if (!cancelled) {
          setLoadError(
            caught instanceof Error
              ? caught.message
              : "Failed to load splits",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadGroups();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setCreateError(null);
    try {
      const response = await fetch("/api/bill-splitter/groups", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!response.ok) {
        throw new Error(await readError(response, "Failed to create split"));
      }
      const data = (await response.json()) as {
        group?: { id?: unknown };
      };
      const groupId = data.group?.id;
      if (typeof groupId !== "string" || !groupId) {
        throw new Error("Split response was missing a split id");
      }
      router.push(`/tools/bill-splitter/${groupId}`);
    } catch (caught) {
      setCreateError(
        caught instanceof Error ? caught.message : "Failed to create split",
      );
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-3xl leading-none text-ink">
          Bill splitter
        </h2>
        <p className="mt-1 text-sm text-muted">
          Create a split or open an existing one.
        </p>
      </div>

      <form onSubmit={(event) => void handleCreate(event)} className="space-y-2">
        <label htmlFor="split-name" className="block text-sm font-medium text-ink">
          Split name
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="split-name"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={busy}
            className="min-w-0 flex-1 rounded-full border border-line bg-card px-4 py-2 text-sm text-ink outline-none transition focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
          >
            Create split
          </button>
        </div>
      </form>

      {loadError ? (
        <p role="alert" className="text-sm text-accent">
          {loadError}
        </p>
      ) : null}

      {createError ? (
        <p role="alert" className="text-sm text-accent">
          {createError}
        </p>
      ) : null}

      {loading ? (
        <p role="status" className="text-sm text-muted">
          Loading splits…
        </p>
      ) : null}

      {!loading && !loadError && groups.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-5 py-10 text-center text-sm text-muted">
          No splits yet.
        </p>
      ) : null}

      <ul className="space-y-3">
        {groups.map((group) => (
          <li key={group.id}>
            <Link
              href={`/tools/bill-splitter/${group.id}`}
              className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4 transition hover:border-accent"
            >
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-sm font-medium text-ink">
                  {group.name}
                </p>
                {group.isOwner ? (
                  <span className="rounded-full bg-pill px-2 py-0.5 text-[10px] font-semibold tracking-wide text-muted uppercase">
                    Owner
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <p>{`${group.participantCount} participants`}</p>
                <p>{`${group.entryCount} additions`}</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
