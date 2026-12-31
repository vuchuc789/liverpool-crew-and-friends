"use client";

import { useEffect, useState, type JSX } from "react";
import { ROLES, type Role } from "@/lib/roles";
import type { UserSummary } from "@/lib/user-store";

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

export function UsersClient(): JSX.Element {
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Role>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadUsers() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/admin/users");
        if (!response.ok) {
          throw new Error(await readError(response, "Failed to load users"));
        }
        const data = (await response.json()) as { users?: UserSummary[] };
        const loaded = Array.isArray(data.users) ? data.users : [];
        if (!cancelled) {
          setUsers(loaded);
          setDrafts(
            Object.fromEntries(loaded.map((entry) => [entry.id, entry.role])),
          );
        }
      } catch (caught) {
        if (!cancelled) {
          setError(
            caught instanceof Error ? caught.message : "Failed to load users",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadUsers();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSave(member: UserSummary) {
    const role = drafts[member.id] ?? member.role;
    setSavingId(member.id);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(member.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ role }),
        },
      );
      if (!response.ok) {
        throw new Error(await readError(response, "Failed to update role"));
      }
      const data = (await response.json()) as { user?: UserSummary };
      if (!data.user) {
        throw new Error("User response was missing a user");
      }
      const updated = data.user;
      setUsers((current) =>
        current.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
      setDrafts((current) => ({ ...current, [updated.id]: updated.role }));
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Failed to update role",
      );
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {loading ? (
        <p role="status" className="text-sm text-muted">
          Loading…
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-accent">
          {error}
        </p>
      ) : null}

      {!loading && !error && users.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-5 py-10 text-center text-sm text-muted">
          No users yet.
        </p>
      ) : null}

      <ul className="space-y-3">
        {users.map((member) => {
          const draft = drafts[member.id] ?? member.role;
          const saving = savingId === member.id;
          return (
            <li
              key={member.id}
              className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-medium text-ink">
                    {member.name}
                  </p>
                  {member.protected ? (
                    <span className="rounded-full bg-pill px-2 py-0.5 text-[10px] font-semibold tracking-wide text-muted uppercase">
                      Protected admin
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 truncate text-xs text-muted">
                  {member.email}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  Joined {member.createdAt.slice(0, 10)}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label={`Role for ${member.email}`}
                  value={draft}
                  disabled={member.protected || saving}
                  onChange={(event) =>
                    setDrafts((current) => ({
                      ...current,
                      [member.id]: event.target.value as Role,
                    }))
                  }
                  className="rounded-xl border border-line bg-page px-3 py-2 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30 disabled:opacity-60"
                >
                  {ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label={`Save role for ${member.email}`}
                  disabled={member.protected || saving}
                  onClick={() => handleSave(member)}
                  className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
                >
                  {saving ? "Saving…" : "Save"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
