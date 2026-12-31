import { describe, expect, it } from "vitest";
import {
  ADMIN_SESSION_MAX_AGE_SECONDS,
  createAdminSessionToken,
  isAdminRequest,
  readRequestCookie,
  verifyAdminSecret,
  verifyAdminSessionToken,
} from "@/lib/auth";

describe("admin auth", () => {
  it("creates and verifies a session token", () => {
    const token = createAdminSessionToken("s3cret", 1_000);
    expect(verifyAdminSessionToken(token, "s3cret", 1_000)).toBe(true);
  });

  it("rejects tampered signatures, tampered payloads, and wrong secrets", () => {
    const token = createAdminSessionToken("s3cret", 1_000);
    const [payload, signature] = token.split(".");
    const tamperedSignature = `${payload}.${signature.slice(0, -1)}${signature.endsWith("A") ? "B" : "A"}`;
    const tamperedPayload = `${Number(payload) + 1}.${signature}`;

    expect(verifyAdminSessionToken(tamperedSignature, "s3cret", 1_000)).toBe(false);
    expect(verifyAdminSessionToken(tamperedPayload, "s3cret", 1_000)).toBe(false);
    expect(verifyAdminSessionToken(token, "other-secret", 1_000)).toBe(false);
  });

  it("expires tokens after the max age", () => {
    const token = createAdminSessionToken("s3cret", 1_000);
    const maxAgeMs = ADMIN_SESSION_MAX_AGE_SECONDS * 1000;
    expect(verifyAdminSessionToken(token, "s3cret", 1_000 + maxAgeMs - 1)).toBe(true);
    expect(verifyAdminSessionToken(token, "s3cret", 1_000 + maxAgeMs)).toBe(false);
  });

  it("rejects missing or empty secrets and tokens", () => {
    const token = createAdminSessionToken("s3cret", 1_000);
    expect(verifyAdminSessionToken(token, undefined, 1_000)).toBe(false);
    expect(verifyAdminSessionToken(token, "", 1_000)).toBe(false);
    expect(verifyAdminSessionToken(undefined, "s3cret", 1_000)).toBe(false);
    expect(verifyAdminSessionToken("", "s3cret", 1_000)).toBe(false);
    expect(verifyAdminSessionToken("not-a-token", "s3cret", 1_000)).toBe(false);
    expect(verifyAdminSecret("", "")).toBe(false);
    expect(verifyAdminSecret("s3cret", undefined)).toBe(false);
    expect(verifyAdminSecret(undefined, "s3cret")).toBe(false);
    expect(verifyAdminSecret("s3cret", "s3cret")).toBe(true);
    expect(verifyAdminSecret("wrong", "s3cret")).toBe(false);
  });

  it("reads a cookie from the Cookie header", () => {
    const request = new Request("http://x", {
      headers: { cookie: "a=1; lcf_admin=token; b=2" },
    });
    expect(readRequestCookie(request, "lcf_admin")).toBe("token");
    expect(readRequestCookie(request, "missing")).toBeUndefined();
  });

  it("guards requests with a valid admin cookie", () => {
    const token = createAdminSessionToken("s3cret", 1_000);
    const valid = new Request("http://x", {
      headers: { cookie: `lcf_admin=${token}` },
    });
    const absent = new Request("http://x");
    const invalid = new Request("http://x", {
      headers: { cookie: "lcf_admin=bogus" },
    });

    expect(isAdminRequest(valid, "s3cret", 1_000)).toBe(true);
    expect(isAdminRequest(absent, "s3cret", 1_000)).toBe(false);
    expect(isAdminRequest(invalid, "s3cret", 1_000)).toBe(false);
  });
});
