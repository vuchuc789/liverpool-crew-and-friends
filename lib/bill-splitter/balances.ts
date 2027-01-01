import { calculateShares } from "@/lib/bill-splitter/splitting";
import type { BillSplitBalance } from "@/lib/bill-splitter/types";

export type BillSplitEntryLike = {
  paidById: string;
  involvedUserIds: readonly string[];
  amountPence: number;
};

export function calculateBalances(
  participantIds: readonly string[],
  entries: readonly BillSplitEntryLike[],
): BillSplitBalance[] {
  const balances = new Map<string, number>();
  for (const id of participantIds) {
    balances.set(id, 0);
  }

  for (const entry of entries) {
    if (balances.has(entry.paidById)) {
      balances.set(entry.paidById, (balances.get(entry.paidById) ?? 0) + entry.amountPence);
    }
    const shares = calculateShares(entry.amountPence, entry.involvedUserIds);
    for (const [userId, share] of Object.entries(shares)) {
      if (balances.has(userId)) {
        balances.set(userId, (balances.get(userId) ?? 0) - share);
      }
    }
  }

  return participantIds.map((userId) => ({
    userId,
    balancePence: balances.get(userId) ?? 0,
  }));
}
