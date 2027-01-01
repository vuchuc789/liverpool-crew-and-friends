import { describe, expect, it } from "vitest";
import { BillSplitterError } from "@/lib/bill-splitter/types";
import {
  calculateShares,
  normalizeInvolvedIds,
} from "@/lib/bill-splitter/splitting";

describe("splitting", () => {
  it("splits evenly and gives remainder pennies to sorted ids", () => {
    expect(calculateShares(1000, ["c", "a", "b"])).toEqual({
      a: 334,
      b: 333,
      c: 333,
    });
    expect(calculateShares(1, ["c", "a", "b"])).toEqual({ a: 1, b: 0, c: 0 });
  });

  it("is independent of input order", () => {
    expect(calculateShares(1000, ["b", "a", "c"])).toEqual(
      calculateShares(1000, ["c", "b", "a"]),
    );
  });

  it("rejects empty or duplicate involved ids", () => {
    expect(normalizeInvolvedIds([])).toBeNull();
    expect(normalizeInvolvedIds(["a", "a"])).toBeNull();
    expect(normalizeInvolvedIds(["b", "a"])).toEqual(["a", "b"]);
    expect(() => calculateShares(100, [])).toThrow(BillSplitterError);
    expect(() => calculateShares(100, ["a", "a"])).toThrow(BillSplitterError);
  });
});
