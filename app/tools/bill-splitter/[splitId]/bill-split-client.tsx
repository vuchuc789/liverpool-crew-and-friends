"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type JSX } from "react";
import { formatPence } from "@/lib/bill-splitter/money";
import { canModifyEntry } from "@/lib/bill-splitter/permissions";
import type {
  BillSplitEntry,
  BillSplitEntryInput,
  BillSplitMember,
  BillSplitSnapshot,
} from "@/lib/bill-splitter/types";
import { EntryForm } from "./entry-form";

function displayName(person: {
  name: string;
  nickname: string | null;
}): string {
  return person.nickname ?? person.name;
}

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

export function BillSplitClient({
  initialSnapshot,
}: {
  initialSnapshot: BillSplitSnapshot;
}): JSX.Element {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<BillSplitSnapshot>(initialSnapshot);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<BillSplitEntry | null>(
    null,
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [addFormKey, setAddFormKey] = useState(0);
  const [managementError, setManagementError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(snapshot.group.name);
  const [savingRename, setSavingRename] = useState(false);
  const [pendingDeleteSplit, setPendingDeleteSplit] = useState(false);
  const [deletingSplit, setDeletingSplit] = useState(false);
  const [members, setMembers] = useState<BillSplitMember[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [addingParticipant, setAddingParticipant] = useState(false);
  const [removingParticipantId, setRemovingParticipantId] = useState<
    string | null
  >(null);

  const canManageParticipants = snapshot.viewer.canManageParticipants;

  useEffect(() => {
    if (!canManageParticipants) return;
    let cancelled = false;
    async function loadMembers(): Promise<void> {
      try {
        const response = await fetch("/api/bill-splitter/members");
        if (!response.ok) {
          const message = await readError(response, "Failed to load members");
          if (!cancelled) setManagementError(message);
          return;
        }
        const data = (await response.json()) as {
          members?: BillSplitMember[];
        };
        if (!cancelled && Array.isArray(data.members)) {
          setMembers(data.members);
        }
      } catch (error) {
        if (!cancelled) {
          setManagementError(
            error instanceof Error ? error.message : "Failed to load members",
          );
        }
      }
    }
    void loadMembers();
    return () => {
      cancelled = true;
    };
  }, [canManageParticipants]);

  const participants = snapshot.group.participants;
  const names = new Map<string, string>();
  for (const participant of participants) {
    names.set(participant.id, displayName(participant));
  }
  const nameFor = (userId: string) => names.get(userId) ?? userId;
  const ownerName = nameFor(snapshot.group.ownerId);

  const viewerIsParticipant = participants.some(
    (participant) => participant.id === snapshot.viewer.id,
  );
  const defaultPayerId = viewerIsParticipant
    ? snapshot.viewer.id
    : (participants[0]?.id ?? "");
  const participantIds = participants.map((participant) => participant.id);

  async function handleCreateEntry(input: BillSplitEntryInput): Promise<void> {
    setEntryError(null);
    try {
      const response = await fetch(
        `/api/bill-splitter/groups/${snapshot.group.id}/entries`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(input),
        },
      );
      if (!response.ok) {
        setEntryError(await readError(response, "Failed to add addition"));
        return;
      }
      const data = (await response.json()) as {
        snapshot?: BillSplitSnapshot;
      };
      if (!data.snapshot) {
        setEntryError("Add addition response was missing a snapshot");
        return;
      }
      setSnapshot(data.snapshot);
      setAddFormKey((current) => current + 1);
    } catch (error) {
      setEntryError(
        error instanceof Error ? error.message : "Failed to add addition",
      );
    }
  }

  async function handleUpdateEntry(
    entryId: string,
    input: BillSplitEntryInput,
  ): Promise<void> {
    setEntryError(null);
    try {
      const response = await fetch(
        `/api/bill-splitter/groups/${snapshot.group.id}/entries/${entryId}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(input),
        },
      );
      if (!response.ok) {
        setEntryError(await readError(response, "Failed to save changes"));
        return;
      }
      const data = (await response.json()) as {
        snapshot?: BillSplitSnapshot;
      };
      if (!data.snapshot) {
        setEntryError("Save changes response was missing a snapshot");
        return;
      }
      setSnapshot(data.snapshot);
      setEditingId(null);
    } catch (error) {
      setEntryError(
        error instanceof Error ? error.message : "Failed to save changes",
      );
    }
  }

  function openDeleteDialog(entry: BillSplitEntry): void {
    setEntryError(null);
    setPendingDelete(entry);
  }

  function closeDeleteDialog(): void {
    if (deletingId) return;
    setPendingDelete(null);
    setEntryError(null);
  }

  async function handleConfirmDelete(): Promise<void> {
    const entry = pendingDelete;
    if (!entry || deletingId) return;
    setDeletingId(entry.id);
    setEntryError(null);
    try {
      const response = await fetch(
        `/api/bill-splitter/groups/${snapshot.group.id}/entries/${entry.id}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        setEntryError(await readError(response, "Failed to delete addition"));
        return;
      }
      const data = (await response.json()) as {
        snapshot?: BillSplitSnapshot;
      };
      if (!data.snapshot) {
        setEntryError("Delete response was missing a snapshot");
        return;
      }
      setSnapshot(data.snapshot);
      setPendingDelete(null);
      if (editingId === entry.id) {
        setEditingId(null);
      }
    } catch (error) {
      setEntryError(
        error instanceof Error ? error.message : "Failed to delete addition",
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function handleRename(): Promise<void> {
    if (savingRename) return;
    setSavingRename(true);
    setManagementError(null);
    try {
      const response = await fetch(
        `/api/bill-splitter/groups/${snapshot.group.id}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: renameValue }),
        },
      );
      if (!response.ok) {
        setManagementError(await readError(response, "Failed to rename split"));
        return;
      }
      const data = (await response.json()) as {
        snapshot?: BillSplitSnapshot;
      };
      if (!data.snapshot) {
        setManagementError("Rename response was missing a snapshot");
        return;
      }
      setSnapshot(data.snapshot);
      setRenaming(false);
    } catch (error) {
      setManagementError(
        error instanceof Error ? error.message : "Failed to rename split",
      );
    } finally {
      setSavingRename(false);
    }
  }

  async function handleDeleteSplit(): Promise<void> {
    if (deletingSplit) return;
    setDeletingSplit(true);
    setManagementError(null);
    try {
      const response = await fetch(
        `/api/bill-splitter/groups/${snapshot.group.id}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        setManagementError(await readError(response, "Failed to delete split"));
        return;
      }
      setPendingDeleteSplit(false);
      router.push("/tools/bill-splitter");
    } catch (error) {
      setManagementError(
        error instanceof Error ? error.message : "Failed to delete split",
      );
    } finally {
      setDeletingSplit(false);
    }
  }

  async function handleAddParticipant(): Promise<void> {
    if (!selectedMemberId || addingParticipant) return;
    setAddingParticipant(true);
    setManagementError(null);
    try {
      const response = await fetch(
        `/api/bill-splitter/groups/${snapshot.group.id}/participants`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ userId: selectedMemberId }),
        },
      );
      if (!response.ok) {
        setManagementError(
          await readError(response, "Failed to add participant"),
        );
        return;
      }
      const data = (await response.json()) as {
        snapshot?: BillSplitSnapshot;
      };
      if (!data.snapshot) {
        setManagementError("Add participant response was missing a snapshot");
        return;
      }
      setSnapshot(data.snapshot);
      setSelectedMemberId("");
    } catch (error) {
      setManagementError(
        error instanceof Error ? error.message : "Failed to add participant",
      );
    } finally {
      setAddingParticipant(false);
    }
  }

  async function handleRemoveParticipant(userId: string): Promise<void> {
    if (removingParticipantId) return;
    setRemovingParticipantId(userId);
    setManagementError(null);
    try {
      const response = await fetch(
        `/api/bill-splitter/groups/${snapshot.group.id}/participants/${userId}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        setManagementError(
          await readError(response, "Failed to remove participant"),
        );
        return;
      }
      const data = (await response.json()) as {
        snapshot?: BillSplitSnapshot;
      };
      if (!data.snapshot) {
        setManagementError(
          "Remove participant response was missing a snapshot",
        );
        return;
      }
      setSnapshot(data.snapshot);
    } catch (error) {
      setManagementError(
        error instanceof Error ? error.message : "Failed to remove participant",
      );
    } finally {
      setRemovingParticipantId(null);
    }
  }

  const availableMembers = members.filter(
    (member) => !names.has(member.id),
  );

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/tools/bill-splitter"
          className="mb-8 inline-block text-sm text-muted transition hover:text-ink"
        >
          ← Back to bill splitter
        </Link>
        <h1 className="font-display text-5xl leading-none tracking-tight text-ink">
          {snapshot.group.name}
        </h1>
        <p className="mt-3 text-sm text-muted">{`Owner: ${ownerName}`}</p>
        {snapshot.viewer.canManageGroup ? (
          <div className="mt-4">
            {renaming ? (
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="rename-split"
                    className="block text-sm font-medium text-ink"
                  >
                    Split name
                  </label>
                  <input
                    id="rename-split"
                    type="text"
                    value={renameValue}
                    onChange={(event) => setRenameValue(event.target.value)}
                    disabled={savingRename}
                    className="w-full rounded-xl border border-line bg-card px-4 py-2.5 text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30 disabled:opacity-60"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRename()}
                    disabled={savingRename}
                    className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
                  >
                    Save name
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenaming(false);
                      setRenameValue(snapshot.group.name);
                    }}
                    disabled={savingRename}
                    className="rounded-full border border-line px-4 py-2 text-sm font-medium text-muted transition hover:border-ink/40 hover:text-ink disabled:opacity-60"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setManagementError(null);
                    setRenameValue(snapshot.group.name);
                    setRenaming(true);
                  }}
                  className="rounded-full border border-line px-3 py-1.5 text-xs font-medium text-muted transition hover:border-accent hover:text-accent"
                >
                  Rename split
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setManagementError(null);
                    setPendingDeleteSplit(true);
                  }}
                  className="rounded-full border border-line px-3 py-1.5 text-xs font-medium text-muted transition hover:border-accent hover:text-accent"
                >
                  Delete split
                </button>
              </div>
            )}
          </div>
        ) : null}
        {managementError && !pendingDeleteSplit ? (
          <p role="alert" className="mt-4 text-sm text-accent">
            {managementError}
          </p>
        ) : null}
      </div>

      <section
        aria-label="People"
        className="rounded-2xl border border-line bg-card p-5"
      >
        <h2 className="font-display text-2xl leading-none text-ink">People</h2>
        <ul className="mt-4 space-y-2">
          {participants.map((participant) => (
            <li
              key={participant.id}
              className="flex flex-wrap items-center gap-2 text-sm text-ink"
            >
              <span>{displayName(participant)}</span>
              {participant.id === snapshot.group.ownerId ? (
                <span className="rounded-full bg-pill px-2 py-0.5 text-[10px] font-semibold tracking-wide text-muted uppercase">
                  Owner
                </span>
              ) : null}
              {canManageParticipants &&
              participant.id !== snapshot.group.ownerId ? (
                <button
                  type="button"
                  aria-label={`Remove ${displayName(participant)}`}
                  onClick={() => void handleRemoveParticipant(participant.id)}
                  disabled={removingParticipantId === participant.id}
                  className="rounded-full border border-line px-3 py-1.5 text-xs font-medium text-muted transition hover:border-accent hover:text-accent disabled:opacity-60"
                >
                  Remove
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        {canManageParticipants ? (
          <div className="mt-4 space-y-1">
            <label
              htmlFor="add-participant"
              className="block text-sm font-medium text-ink"
            >
              Add participant
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <select
                id="add-participant"
                value={selectedMemberId}
                onChange={(event) => setSelectedMemberId(event.target.value)}
                disabled={addingParticipant}
                className="rounded-xl border border-line bg-card px-4 py-2.5 text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30 disabled:opacity-60"
              >
                <option value="">Select a person</option>
                {availableMembers.map((member) => (
                  <option key={member.id} value={member.id}>
                    {displayName(member)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void handleAddParticipant()}
                disabled={!selectedMemberId || addingParticipant}
                className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
              >
                Add person
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <section
        aria-label="Additions"
        className="rounded-2xl border border-line bg-card p-5"
      >
        <h2 className="font-display text-2xl leading-none text-ink">
          Additions
        </h2>
        {entryError && !pendingDelete ? (
          <p role="alert" className="mt-4 text-sm text-accent">
            {entryError}
          </p>
        ) : null}
        {snapshot.viewer.canAddEntry && editingId === null ? (
          <EntryForm
            key={`add-${addFormKey}`}
            participants={participants}
            initialValues={{
              paidById: defaultPayerId,
              involvedUserIds: participantIds,
              amountPence: 0,
              note: "",
            }}
            submitLabel="Add addition"
            onSubmit={handleCreateEntry}
          />
        ) : null}
        {snapshot.entries.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-line px-5 py-8 text-center text-sm text-muted">
            No additions yet.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {snapshot.entries.map((entry) => {
              const canModify = canModifyEntry(
                snapshot.viewer,
                entry,
                snapshot.group.ownerId,
              );
              if (editingId === entry.id) {
                return (
                  <li
                    key={entry.id}
                    className="rounded-xl border border-line bg-page p-4"
                  >
                    <EntryForm
                      key={`edit-${entry.id}`}
                      participants={participants}
                      initialValues={{
                        paidById: entry.paidById,
                        involvedUserIds: entry.involvedUserIds,
                        amountPence: entry.amountPence,
                        note: entry.note,
                      }}
                      submitLabel="Save changes"
                      onSubmit={(input) => handleUpdateEntry(entry.id, input)}
                      onCancel={() => setEditingId(null)}
                    />
                  </li>
                );
              }
              return (
                <li
                  key={entry.id}
                  className="rounded-xl border border-line bg-page p-4"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium text-ink">{entry.note}</p>
                    <p className="text-sm font-semibold text-ink">
                      {formatPence(entry.amountPence)}
                    </p>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {`Paid by ${nameFor(entry.paidById)}`}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {`For ${entry.involvedUserIds.map(nameFor).join(", ")}`}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {`Added ${entry.createdAt.slice(0, 10)}`}
                  </p>
                  {entry.updatedAt !== entry.createdAt ? (
                    <p className="mt-1 text-xs text-muted">
                      {`Edited ${entry.updatedAt.slice(0, 10)}`}
                    </p>
                  ) : null}
                  {canModify ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        aria-label={`Edit ${entry.note}`}
                        onClick={() => {
                          setEntryError(null);
                          setEditingId(entry.id);
                        }}
                        disabled={deletingId === entry.id}
                        className="rounded-full border border-line px-3 py-1.5 text-xs font-medium text-muted transition hover:border-accent hover:text-accent disabled:opacity-60"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${entry.note}`}
                        onClick={() => openDeleteDialog(entry)}
                        disabled={deletingId === entry.id}
                        className="rounded-full border border-line px-3 py-1.5 text-xs font-medium text-muted transition hover:border-accent hover:text-accent disabled:opacity-60"
                      >
                        Delete
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section
        aria-label="Balances"
        className="rounded-2xl border border-line bg-card p-5"
      >
        <h2 className="font-display text-2xl leading-none text-ink">
          Balances
        </h2>
        <ul className="mt-4 space-y-2">
          {snapshot.balances.map((balance) => {
            const name = nameFor(balance.userId);
            const label =
              balance.balancePence > 0
                ? `${name} is owed ${formatPence(balance.balancePence)}`
                : balance.balancePence < 0
                  ? `${name} owes ${formatPence(-balance.balancePence)}`
                  : `${name} is settled up`;
            return (
              <li key={balance.userId} className="text-sm text-ink">
                {label}
              </li>
            );
          })}
        </ul>
      </section>

      <section
        aria-label="Suggested transfers"
        className="rounded-2xl border border-line bg-card p-5"
      >
        <h2 className="font-display text-2xl leading-none text-ink">
          Suggested transfers
        </h2>
        {snapshot.settlements.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-line px-5 py-8 text-center text-sm text-muted">
            All settled up.
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {snapshot.settlements.map((transfer, index) => (
              <li
                key={`${transfer.fromUserId}-${transfer.toUserId}-${index}`}
                className="text-sm text-ink"
              >
                {`${nameFor(transfer.fromUserId)} pays ${nameFor(transfer.toUserId)} ${formatPence(transfer.amountPence)}`}
              </li>
            ))}
          </ul>
        )}
      </section>

      {pendingDeleteSplit ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!deletingSplit) setPendingDeleteSplit(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-split-dialog-title"
            className="w-full max-w-md rounded-2xl border border-line bg-card p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="delete-split-dialog-title"
              className="font-display text-3xl leading-none text-ink"
            >
              Delete this split?
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              “{snapshot.group.name}” and all of its additions will be
              permanently removed. This cannot be undone.
            </p>
            {managementError ? (
              <p role="alert" className="mt-3 text-sm text-accent">
                {managementError}
              </p>
            ) : null}
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingDeleteSplit(false)}
                disabled={deletingSplit}
                className="rounded-full border border-line px-4 py-2 text-sm font-medium text-muted transition hover:border-ink/40 hover:text-ink disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteSplit()}
                disabled={deletingSplit}
                className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
              >
                Delete split
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {pendingDelete ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={closeDeleteDialog}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-addition-dialog-title"
            className="w-full max-w-md rounded-2xl border border-line bg-card p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="delete-addition-dialog-title"
              className="font-display text-3xl leading-none text-ink"
            >
              Delete this addition?
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              “{pendingDelete.note}” will be removed from this split. This
              cannot be undone.
            </p>
            {entryError ? (
              <p role="alert" className="mt-3 text-sm text-accent">
                {entryError}
              </p>
            ) : null}
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={closeDeleteDialog}
                disabled={deletingId === pendingDelete.id}
                className="rounded-full border border-line px-4 py-2 text-sm font-medium text-muted transition hover:border-ink/40 hover:text-ink disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={deletingId === pendingDelete.id}
                className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
              >
                Delete addition
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
