"use client";

import { useId, useState, type FormEvent, type JSX } from "react";
import {
  formatPenceInput,
  parsePoundsToPence,
} from "@/lib/bill-splitter/money";
import type {
  BillSplitEntryInput,
  BillSplitParticipant,
} from "@/lib/bill-splitter/types";

export type EntryFormProps = {
  participants: BillSplitParticipant[];
  initialValues?: {
    paidById: string;
    involvedUserIds: string[];
    amountPence: number;
    note: string;
  };
  submitLabel: string;
  onSubmit: (input: BillSplitEntryInput) => Promise<void>;
  onCancel?: () => void;
};

function displayName(participant: BillSplitParticipant): string {
  return participant.nickname ?? participant.name;
}

export function EntryForm({
  participants,
  initialValues,
  submitLabel,
  onSubmit,
  onCancel,
}: EntryFormProps): JSX.Element {
  const id = useId();
  const payerId = `${id}-payer`;
  const amountId = `${id}-amount`;
  const noteId = `${id}-note`;

  const [paidById, setPaidById] = useState(
    initialValues?.paidById ?? participants[0]?.id ?? "",
  );
  const [amount, setAmount] = useState(
    initialValues && initialValues.amountPence > 0
      ? formatPenceInput(initialValues.amountPence)
      : "",
  );
  const [note, setNote] = useState(initialValues?.note ?? "");
  const [involvedUserIds, setInvolvedUserIds] = useState<string[]>(
    initialValues?.involvedUserIds ?? participants.map((participant) => participant.id),
  );
  const [amountError, setAmountError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const currentParticipantIds = new Set(
    participants.map((participant) => participant.id),
  );
  const effectivePaidById = currentParticipantIds.has(paidById)
    ? paidById
    : (participants[0]?.id ?? "");
  const effectiveInvolvedUserIds = involvedUserIds.filter((userId) =>
    currentParticipantIds.has(userId),
  );

  function toggleInvolved(userId: string) {
    setInvolvedUserIds((current) =>
      current.includes(userId)
        ? current.filter((candidate) => candidate !== userId)
        : [...current, userId],
    );
  }

  function selectAll() {
    setInvolvedUserIds(participants.map((participant) => participant.id));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const amountPence = parsePoundsToPence(amount);
    if (amountPence === null) {
      setAmountError("Enter a valid amount in pounds");
      return;
    }
    setAmountError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        paidById: effectivePaidById,
        involvedUserIds: effectiveInvolvedUserIds,
        amountPence,
        note,
      });
    } catch {
      // The parent component surfaces submission errors.
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-4 space-y-4 rounded-xl border border-line bg-page p-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label
            htmlFor={payerId}
            className="block text-sm font-medium text-ink"
          >
            Payer
          </label>
          <select
            id={payerId}
            value={effectivePaidById}
            disabled={submitting}
            onChange={(event) => setPaidById(event.target.value)}
            className="w-full rounded-xl border border-line bg-card px-4 py-2.5 text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30 disabled:opacity-60"
          >
            {participants.map((participant) => (
              <option key={participant.id} value={participant.id}>
                {displayName(participant)}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <label
            htmlFor={amountId}
            className="block text-sm font-medium text-ink"
          >
            Amount (£)
          </label>
          <input
            id={amountId}
            type="text"
            inputMode="decimal"
            value={amount}
            disabled={submitting}
            onChange={(event) => setAmount(event.target.value)}
            className="w-full rounded-xl border border-line bg-card px-4 py-2.5 text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30 disabled:opacity-60"
          />
          {amountError ? (
            <p role="alert" className="text-xs text-accent">
              {amountError}
            </p>
          ) : null}
        </div>
      </div>

      <div className="space-y-2">
        <label htmlFor={noteId} className="block text-sm font-medium text-ink">
          Note
        </label>
        <input
          id={noteId}
          type="text"
          value={note}
          disabled={submitting}
          onChange={(event) => setNote(event.target.value)}
          className="w-full rounded-xl border border-line bg-card px-4 py-2.5 text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30 disabled:opacity-60"
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-ink">Involved</legend>
        <div className="flex flex-wrap gap-3">
          {participants.map((participant) => (
            <label
              key={participant.id}
              className="flex items-center gap-2 text-sm text-ink"
            >
              <input
                type="checkbox"
                checked={effectiveInvolvedUserIds.includes(participant.id)}
                disabled={submitting}
                onChange={() => toggleInvolved(participant.id)}
                className="size-4 accent-accent"
              />
              {displayName(participant)}
            </label>
          ))}
        </div>
        <button
          type="button"
          onClick={selectAll}
          disabled={submitting}
          className="text-xs text-muted underline-offset-2 transition hover:text-ink hover:underline disabled:opacity-60"
        >
          Select all
        </button>
      </fieldset>

      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center justify-center rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
        >
          {submitLabel}
        </button>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="rounded-full border border-line px-4 py-2 text-sm font-medium text-muted transition hover:border-ink/40 hover:text-ink disabled:opacity-60"
          >
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}
