import { describe, expect, it } from "vitest";
import { BillSplitterError } from "@/lib/bill-splitter/types";
import {
  parseAmountPence,
  parseEntryInput,
  parseGroupName,
  parseNote,
  parseUserId,
} from "@/lib/bill-splitter/validation";

describe("bill splitter validation", () => {
  it("trims group names and enforces 1–80 characters", () => {
    expect(parseGroupName("  Dinner  ")).toBe("Dinner");
    expect(() => parseGroupName("   ")).toThrow(BillSplitterError);
    expect(() => parseGroupName("x".repeat(81))).toThrow(BillSplitterError);
    expect(() => parseGroupName(42)).toThrow(BillSplitterError);
  });

  it("requires a trimmed 1–200 character note", () => {
    expect(parseNote("  Pizza  ")).toBe("Pizza");
    expect(() => parseNote("")).toThrow(BillSplitterError);
    expect(() => parseNote("x".repeat(201))).toThrow(BillSplitterError);
  });

  it("accepts only safe positive integer pence up to the cap", () => {
    expect(parseAmountPence(1250)).toBe(1250);
    expect(parseAmountPence(100_000_000)).toBe(100_000_000);
    for (const value of [0, -1, 12.5, "1250", 100_000_001, Number.NaN]) {
      expect(() => parseAmountPence(value)).toThrow(BillSplitterError);
    }
  });

  it("validates entry inputs and normalizes involved ids", () => {
    expect(
      parseEntryInput({
        paidById: "a",
        involvedUserIds: ["b", "a"],
        amountPence: 500,
        note: "  Taxi ",
      }),
    ).toEqual({
      paidById: "a",
      involvedUserIds: ["a", "b"],
      amountPence: 500,
      note: "Taxi",
    });
    expect(() =>
      parseEntryInput({
        paidById: "a",
        involvedUserIds: [],
        amountPence: 500,
        note: "Taxi",
      }),
    ).toThrow(BillSplitterError);
    expect(() =>
      parseEntryInput({
        paidById: "",
        involvedUserIds: ["a"],
        amountPence: 500,
        note: "Taxi",
      }),
    ).toThrow(BillSplitterError);
    expect(parseUserId("user-1")).toBe("user-1");
    expect(() => parseUserId("")).toThrow(BillSplitterError);
  });
});
