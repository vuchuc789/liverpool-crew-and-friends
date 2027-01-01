import { MAX_AMOUNT_PENCE } from "@/lib/bill-splitter/money";
import { normalizeInvolvedIds } from "@/lib/bill-splitter/splitting";
import { BillSplitterError, type BillSplitEntryInput } from "@/lib/bill-splitter/types";

function badRequest(message: string): BillSplitterError {
  return new BillSplitterError("BAD_REQUEST", message);
}

function parseTrimmedString(
  value: unknown,
  label: string,
  maxLength: number,
): string {
  if (typeof value !== "string") {
    throw badRequest(`${label} must be a string`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLength) {
    throw badRequest(`${label} must be 1–${maxLength} characters`);
  }
  return trimmed;
}

export function parseGroupName(value: unknown): string {
  return parseTrimmedString(value, "Group name", 80);
}

export function parseNote(value: unknown): string {
  return parseTrimmedString(value, "Note", 200);
}

export function parseAmountPence(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value <= 0 ||
    value > MAX_AMOUNT_PENCE
  ) {
    throw badRequest(
      `Amount must be a positive integer of pence up to ${MAX_AMOUNT_PENCE}`,
    );
  }
  return value;
}

export function parseUserId(value: unknown): string {
  if (typeof value !== "string") {
    throw badRequest("User id must be a non-empty string");
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw badRequest("User id must be a non-empty string");
  }
  return trimmed;
}

export function parseEntryInput(value: unknown): BillSplitEntryInput {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw badRequest("Entry input must be an object");
  }
  const record = value as Record<string, unknown>;
  const paidById = parseUserId(record.paidById);

  if (!Array.isArray(record.involvedUserIds)) {
    throw badRequest("Involved users must be a non-empty list of unique ids");
  }
  const involvedUserIds = normalizeInvolvedIds(
    record.involvedUserIds.map((id) => parseUserId(id)),
  );
  if (!involvedUserIds) {
    throw badRequest("Involved users must be a non-empty list of unique ids");
  }

  const amountPence = parseAmountPence(record.amountPence);
  const note = parseNote(record.note);

  return { paidById, involvedUserIds, amountPence, note };
}
