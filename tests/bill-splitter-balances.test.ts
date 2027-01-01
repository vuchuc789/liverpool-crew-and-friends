import { describe, expect, it } from "vitest";
import { calculateBalances } from "@/lib/bill-splitter/balances";

describe("calculateBalances", () => {
  it("credits payer and debits involved shares, including zero participants", () => {
    expect(
      calculateBalances(["a", "b", "c"], [
        { paidById: "a", involvedUserIds: ["a", "b", "c"], amountPence: 1000 },
      ]),
    ).toEqual([
      { userId: "a", balancePence: 666 },
      { userId: "b", balancePence: -333 },
      { userId: "c", balancePence: -333 },
    ]);
    expect(
      calculateBalances(["a", "b", "c"], [
        { paidById: "a", involvedUserIds: ["b", "c"], amountPence: 1000 },
      ]),
    ).toEqual([
      { userId: "a", balancePence: 1000 },
      { userId: "b", balancePence: -500 },
      { userId: "c", balancePence: -500 },
    ]);
  });

  it("always sums to zero across multiple entries", () => {
    const balances = calculateBalances(["a", "b", "c"], [
      { paidById: "a", involvedUserIds: ["a", "b"], amountPence: 501 },
      { paidById: "b", involvedUserIds: ["b", "c"], amountPence: 777 },
    ]);
    expect(balances.reduce((sum, row) => sum + row.balancePence, 0)).toBe(0);
  });
});
