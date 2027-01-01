"use client";

import Link from "next/link";
import { useState, type JSX } from "react";
import { formatPence } from "@/lib/bill-splitter/money";
import type {
  BillSplitParticipant,
  BillSplitSnapshot,
} from "@/lib/bill-splitter/types";

function displayName(participant: BillSplitParticipant): string {
  return participant.nickname ?? participant.name;
}

export function BillSplitClient({
  initialSnapshot,
}: {
  initialSnapshot: BillSplitSnapshot;
}): JSX.Element {
  const [snapshot] = useState<BillSplitSnapshot>(initialSnapshot);
  const participants = snapshot.group.participants;
  const names = new Map<string, string>();
  for (const participant of participants) {
    names.set(participant.id, displayName(participant));
  }
  const nameFor = (userId: string) => names.get(userId) ?? userId;
  const ownerName = nameFor(snapshot.group.ownerId);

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
        {snapshot.entries.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-line px-5 py-8 text-center text-sm text-muted">
            No additions yet.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {snapshot.entries.map((entry) => (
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
              </li>
            ))}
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
    </div>
  );
}
