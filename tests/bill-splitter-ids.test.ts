import { describe, expect, it } from "vitest";
import { isBillSplitId } from "@/lib/bill-splitter/ids";

describe("isBillSplitId", () => {
  it("accepts canonical UUIDs and rejects malformed ids", () => {
    expect(isBillSplitId("00000000-0000-0000-0000-000000000001")).toBe(true);
    expect(isBillSplitId("split-1")).toBe(false);
    expect(isBillSplitId("")).toBe(false);
  });
});
