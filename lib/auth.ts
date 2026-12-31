import { createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE_NAME = "lcf_admin";
export const ADMIN_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

function signExpiry(expiresAt: string, secret: string): string {
  return createHmac("sha256", secret).update(`admin:${expiresAt}`).digest("base64url");
}

export function verifyAdminSecret(
  input: string | null | undefined,
  secret: string | undefined,
): boolean {
  if (typeof input !== "string" || typeof secret !== "string") return false;
  if (input.length === 0 || secret.length === 0) return false;

  const inputBuffer = Buffer.from(input, "utf8");
  const secretBuffer = Buffer.from(secret, "utf8");
  if (inputBuffer.length !== secretBuffer.length) return false;
  return timingSafeEqual(inputBuffer, secretBuffer);
}

export function createAdminSessionToken(secret: string, nowMs: number = Date.now()): string {
  const expiresAt = String(nowMs + ADMIN_SESSION_MAX_AGE_SECONDS * 1000);
  return `${expiresAt}.${signExpiry(expiresAt, secret)}`;
}

export function verifyAdminSessionToken(
  token: string | null | undefined,
  secret: string | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (typeof token !== "string" || typeof secret !== "string") return false;
  if (token.length === 0 || secret.length === 0) return false;

  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [expiresAt, signature] = parts;
  if (!/^\d+$/.test(expiresAt) || signature.length === 0) return false;

  const expiresAtMs = Number(expiresAt);
  if (!Number.isFinite(expiresAtMs) || nowMs >= expiresAtMs) return false;

  const expected = Buffer.from(signExpiry(expiresAt, secret), "utf8");
  const actual = Buffer.from(signature, "utf8");
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export function readRequestCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;

  for (const part of header.split(";")) {
    const trimmed = part.trim();
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    if (trimmed.slice(0, separator) === name) {
      return trimmed.slice(separator + 1);
    }
  }
  return undefined;
}

export function isAdminRequest(
  request: Request,
  secret: string | undefined,
  nowMs: number = Date.now(),
): boolean {
  const token = readRequestCookie(request, ADMIN_COOKIE_NAME);
  return verifyAdminSessionToken(token, secret, nowMs);
}
