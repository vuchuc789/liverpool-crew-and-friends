"use client";

import Link from "next/link";
import { useState, type JSX } from "react";
import { formatPence } from "@/lib/bill-splitter/money";
import { canModifyEntry } from "@/lib/bill-splitter/permissions";
import type {
  BillSplitEntry,
  BillSplitEntryInput,
  BillSplitParticipant,
  BillSplitSnapshot,
} from "@/lib/bill-splitter/types";
import { EntryForm } from "./entry-form";

function displayName(participant: BillSplitParticipant): string {
  return participant.nickname ?? participant.name;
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
  const [snapshot, setSnapshot] = useState<BillSplitSnapshot>(initialSnapshot);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<BillSplitEntry | null>(
    null,
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [addFormKey, setAddFormKey] = useState(0);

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
            </li>
          ))}
        </ul>
      </section>

      <section
        aria-label="Additions"
        className="rounded-2xl border border-line bg-card p-5"
      >
        <h2 className="font-display text-2xl leading-none text-ink">
          Additions
        </h2>
        {entryError ? (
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
                        onClick={() => setPendingDelete(entry)}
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

      {pendingDelete ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!deletingId) setPendingDelete(null);
          }}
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
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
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
