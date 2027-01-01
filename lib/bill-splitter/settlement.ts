import type { BillSplitBalance, BillSplitTransfer } from "@/lib/bill-splitter/types";

export const EXACT_SETTLEMENT_LIMIT = 20;

type NonZeroBalance = { userId: string; balancePence: number };

function compareUserIds(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function greedySettle(balances: readonly NonZeroBalance[]): BillSplitTransfer[] {
  const debtors = balances
    .filter((b) => b.balancePence < 0)
    .map((b) => ({ ...b }))
    .sort((a, b) => {
      if (a.balancePence !== b.balancePence) return a.balancePence - b.balancePence;
      return compareUserIds(a.userId, b.userId);
    });
  const creditors = balances
    .filter((b) => b.balancePence > 0)
    .map((b) => ({ ...b }))
    .sort((a, b) => {
      if (a.balancePence !== b.balancePence) return b.balancePence - a.balancePence;
      return compareUserIds(a.userId, b.userId);
    });

  const transfers: BillSplitTransfer[] = [];
  let debtorIndex = 0;
  let creditorIndex = 0;

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const debt = -debtor.balancePence;
    const credit = creditor.balancePence;
    const amountPence = Math.min(debt, credit);

    if (amountPence > 0) {
      transfers.push({
        fromUserId: debtor.userId,
        toUserId: creditor.userId,
        amountPence,
      });
      debtor.balancePence += amountPence;
      creditor.balancePence -= amountPence;
    }

    if (debtor.balancePence === 0) debtorIndex += 1;
    if (creditor.balancePence === 0) creditorIndex += 1;
  }

  return transfers;
}

function exactSettle(balances: readonly NonZeroBalance[]): BillSplitTransfer[] {
  const m = balances.length;
  const totalMasks = 1 << m;
  const sums = new Array<number>(totalMasks).fill(0);
  const best = new Array<number>(totalMasks).fill(0);

  for (let mask = 1; mask < totalMasks; mask += 1) {
    const bit = mask & -mask;
    const index = Math.log2(bit);
    sums[mask] = sums[mask ^ bit] + balances[index].balancePence;
  }

  for (let mask = 1; mask < totalMasks; mask += 1) {
    const add = sums[mask] === 0 ? 1 : 0;
    let bestValue = -1;
    for (let i = 0; i < m; i += 1) {
      const bit = 1 << i;
      if ((mask & bit) !== 0) {
        const candidate = best[mask ^ bit] + add;
        if (candidate > bestValue) bestValue = candidate;
      }
    }
    best[mask] = bestValue;
  }

  const zeroSumMasks: number[] = [];
  let current = totalMasks - 1;
  while (current !== 0) {
    if (sums[current] === 0) {
      zeroSumMasks.push(current);
    }
    const add = sums[current] === 0 ? 1 : 0;
    let next = 0;
    for (let i = 0; i < m; i += 1) {
      const bit = 1 << i;
      if ((current & bit) !== 0) {
        const previous = current ^ bit;
        if (best[current] === best[previous] + add) {
          next = previous;
          break;
        }
      }
    }
    current = next;
  }

  const transfers: BillSplitTransfer[] = [];
  for (let i = 0; i < zeroSumMasks.length; i += 1) {
    const nextMask = i + 1 < zeroSumMasks.length ? zeroSumMasks[i + 1] : 0;
    const groupMask = zeroSumMasks[i] & ~nextMask;
    const group: NonZeroBalance[] = [];
    for (let j = 0; j < m; j += 1) {
      if ((groupMask & (1 << j)) !== 0) {
        group.push(balances[j]);
      }
    }
    transfers.push(...greedySettle(group));
  }

  return transfers;
}

export function suggestSettlements(balances: readonly BillSplitBalance[]): BillSplitTransfer[] {
  const nonZero = balances
    .filter((b) => b.balancePence !== 0)
    .map((b) => ({ userId: b.userId, balancePence: b.balancePence }));

  if (nonZero.length === 0) {
    return [];
  }

  const total = nonZero.reduce((sum, b) => sum + b.balancePence, 0);
  if (total !== 0) {
    return greedySettle(nonZero);
  }

  if (nonZero.length <= EXACT_SETTLEMENT_LIMIT) {
    return exactSettle(nonZero);
  }

  return greedySettle(nonZero);
}
