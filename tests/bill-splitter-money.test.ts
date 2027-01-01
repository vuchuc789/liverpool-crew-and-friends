import { describe, expect, it } from "vitest";
import {
  formatPence,
  formatPenceInput,
  parsePoundsToPence,
} from "@/lib/bill-splitter/money";

describe("parsePoundsToPence", () => {
  it.each([
    ["12", 1200],
    ["12.5", 1250],
    ["12.50", 1250],
    ["0.01", 1],
    [" 1000000 ", 100_000_000],
  ])("parses %s to %i pence", (input, expected) => {
    expect(parsePoundsToPence(input)).toBe(expected);
  });

  it.each(["", "0", "0.00", "-1", "12.345", "£12", "1,000", "abc", "1000000.01"])(
    "rejects invalid amount %s",
    (input) => {
      expect(parsePoundsToPence(input)).toBeNull();
    },
  );
});

describe("formatPence", () => {
  it("formats GBP with two decimals", () => {
    expect(formatPence(1250)).toBe("£12.50");
    expect(formatPence(-333)).toBe("-£3.33");
  });

  it("formats an editable pound string without a currency symbol", () => {
    expect(formatPenceInput(1250)).toBe("12.50");
    expect(formatPenceInput(5)).toBe("0.05");
    expect(formatPenceInput(100_000_000)).toBe("1000000.00");
  });
});
