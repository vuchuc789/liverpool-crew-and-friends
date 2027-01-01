import { describe, expect, it } from "vitest";
import { suggestSettlements } from "@/lib/bill-splitter/settlement";
import type { BillSplitBalance, BillSplitTransfer } from "@/lib/bill-splitter/types";

function applyTransfers(
  balances: BillSplitBalance[],
  transfers: BillSplitTransfer[],
): Record<string, number> {
  const result = Object.fromEntries(balances.map((b) => [b.userId, b.balancePence]));
  for (const t of transfers) {
    result[t.fromUserId] = (result[t.fromUserId] ?? 0) + t.amountPence;
    result[t.toUserId] = (result[t.toUserId] ?? 0) - t.amountPence;
  }
  return result;
}

describe("suggestSettlements", () => {
  it("returns no transfers when all balances are zero", () => {
    expect(
      suggestSettlements([
        { userId: "a", balancePence: 0 },
        { userId: "b", balancePence: 0 },
      ]),
    ).toEqual([]);
  });

  it("produces a single transfer for one debtor and creditor", () => {
    expect(
      suggestSettlements([
        { userId: "a", balancePence: -1000 },
        { userId: "b", balancePence: 1000 },
      ]),
    ).toEqual([{ fromUserId: "a", toUserId: "b", amountPence: 1000 }]);
  });

  it("uses the exact minimum (3) where greedy would use 4", () => {
    const balances = [
      { userId: "a", balancePence: 600 },
      { userId: "b", balancePence: 400 },
      { userId: "c", balancePence: -300 },
      { userId: "d", balancePence: -300 },
      { userId: "e", balancePence: -400 },
    ];
    const transfers = suggestSettlements(balances);
    expect(transfers).toHaveLength(3);
    expect(applyTransfers(balances, transfers)).toEqual(
      Object.fromEntries(balances.map((b) => [b.userId, 0])),
    );
  });

  it("is deterministic and settles larger groups exactly", () => {
    const balances = [
      { userId: "a", balancePence: 1000 },
      { userId: "b", balancePence: 500 },
      { userId: "c", balancePence: -750 },
      { userId: "d", balancePence: -750 },
    ];
    const first = suggestSettlements(balances);
    expect(first).toEqual(suggestSettlements(balances));
    expect(applyTransfers(balances, first)).toEqual({
      a: 0,
      b: 0,
      c: 0,
      d: 0,
    });
    expect(first).toHaveLength(3);
  });

  it("falls back deterministically when more than 20 balances are non-zero", () => {
    const balances: BillSplitBalance[] = [
      { userId: "debtor", balancePence: -2000 },
      ...Array.from({ length: 20 }, (_, i) => ({
        userId: `creditor-${String(i).padStart(2, "0")}`,
        balancePence: 100,
      })),
    ];
    const transfers = suggestSettlements(balances);
    expect(transfers).toHaveLength(20);
    expect(applyTransfers(balances, transfers)).toEqual(
      Object.fromEntries(balances.map((b) => [b.userId, 0])),
    );
  });
});
