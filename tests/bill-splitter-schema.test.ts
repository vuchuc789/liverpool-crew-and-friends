import { getTableColumns, getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  billSplitEntries,
  billSplitEntryParticipants,
  billSplitParticipants,
  billSplits,
} from "@/db/schema";

describe("bill splitter schema", () => {
  it("defines split, participant, entry, and entry-participant tables with expected columns", () => {
    expect(getTableName(billSplits)).toBe("bill_splits");
    expect(Object.keys(getTableColumns(billSplits)).sort()).toEqual(
      ["createdAt", "id", "name", "ownerId", "updatedAt"],
    );
    expect(getTableName(billSplitParticipants)).toBe("bill_split_participants");
    expect(Object.keys(getTableColumns(billSplitParticipants)).sort()).toEqual(
      ["joinedAt", "splitId", "userId"],
    );
    expect(getTableName(billSplitEntries)).toBe("bill_split_entries");
    expect(Object.keys(getTableColumns(billSplitEntries)).sort()).toEqual(
      ["amountPence", "createdAt", "createdById", "id", "note", "paidById", "splitId", "updatedAt"],
    );
    expect(getTableName(billSplitEntryParticipants)).toBe(
      "bill_split_entry_participants",
    );
    expect(
      Object.keys(getTableColumns(billSplitEntryParticipants)).sort(),
    ).toEqual(["entryId", "userId"]);
  });

  it("requires non-null amounts, notes, owners, and payers", () => {
    const entries = getTableColumns(billSplitEntries);
    expect(entries.amountPence.notNull).toBe(true);
    expect(entries.note.notNull).toBe(true);
    expect(entries.paidById.notNull).toBe(true);
    expect(entries.createdById.notNull).toBe(true);
    expect(getTableColumns(billSplits).ownerId.notNull).toBe(true);
  });
});
