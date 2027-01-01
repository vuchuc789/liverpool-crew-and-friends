export const MAX_AMOUNT_PENCE = 100_000_000;

const AMOUNT_PATTERN = /^\d+(?:\.\d{1,2})?$/;

const gbpFormatter = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
});

export function parsePoundsToPence(input: string): number | null {
  const trimmed = input.trim();
  if (!AMOUNT_PATTERN.test(trimmed)) return null;

  const [whole, fraction = ""] = trimmed.split(".");
  const penceDigits = fraction.padEnd(2, "0");
  const total = BigInt(whole) * BigInt(100) + BigInt(penceDigits);

  if (total <= BigInt(0) || total > BigInt(MAX_AMOUNT_PENCE)) return null;
  return Number(total);
}

export function formatPence(pence: number): string {
  return gbpFormatter.format(pence / 100);
}

export function formatPenceInput(pence: number): string {
  return `${Math.floor(pence / 100)}.${String(pence % 100).padStart(2, "0")}`;
}
