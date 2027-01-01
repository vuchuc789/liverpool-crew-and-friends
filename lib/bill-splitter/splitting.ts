import { BillSplitterError } from "@/lib/bill-splitter/types";

export function normalizeInvolvedIds(ids: readonly string[]): string[] | null {
  if (ids.length === 0) return null;
  const seen = new Set<string>();
  for (const id of ids) {
    if (typeof id !== "string" || id.length === 0 || seen.has(id)) return null;
    seen.add(id);
  }
  return [...ids].sort();
}

export function calculateShares(
  amountPence: number,
  involvedUserIds: readonly string[],
): Record<string, number> {
  if (
    !Number.isSafeInteger(amountPence) ||
    amountPence <= 0
  ) {
    throw new BillSplitterError("BAD_REQUEST", "Amount must be a positive integer of pence");
  }

  const ids = normalizeInvolvedIds(involvedUserIds);
  if (!ids) {
    throw new BillSplitterError(
      "BAD_REQUEST",
      "Involved users must be a non-empty list of unique ids",
    );
  }

  const base = Math.floor(amountPence / ids.length);
  const remainder = amountPence % ids.length;
  const shares: Record<string, number> = {};
  ids.forEach((id, index) => {
    shares[id] = base + (index < remainder ? 1 : 0);
  });
  return shares;
}
