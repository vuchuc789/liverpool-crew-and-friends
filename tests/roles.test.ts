import { afterEach, describe, expect, it, vi } from "vitest";
import {
  effectiveRole,
  getAdminEmail,
  isProtectedAdminEmail,
  isRole,
  normalizeEmail,
  ROLES,
} from "@/lib/roles";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("roles", () => {
  it("defines the exact role list and validates roles", () => {
    expect(ROLES).toEqual(["guest", "member", "admin"]);
    expect(isRole("guest")).toBe(true);
    expect(isRole("member")).toBe(true);
    expect(isRole("admin")).toBe(true);
    expect(isRole("owner")).toBe(false);
    expect(isRole(null)).toBe(false);
    expect(isRole("")).toBe(false);
  });

  it("normalizes email addresses", () => {
    expect(normalizeEmail("  Foo@Example.COM ")).toBe("foo@example.com");
  });

  it("parses ADMIN_EMAIL and detects the protected admin", () => {
    vi.stubEnv("ADMIN_EMAIL", "  Admin@Example.com ");
    expect(getAdminEmail()).toBe("admin@example.com");
    expect(isProtectedAdminEmail("ADMIN@example.com")).toBe(true);

    vi.stubEnv("ADMIN_EMAIL", "");
    expect(getAdminEmail()).toBeNull();
    expect(isProtectedAdminEmail("admin@example.com")).toBe(false);

    vi.stubEnv("ADMIN_EMAIL", "not-an-email");
    expect(getAdminEmail()).toBeNull();
    expect(isProtectedAdminEmail("not-an-email")).toBe(false);
  });

  it("returns null when ADMIN_EMAIL is unset", () => {
    delete process.env.ADMIN_EMAIL;
    expect(getAdminEmail()).toBeNull();
    expect(isProtectedAdminEmail("admin@example.com")).toBe(false);
  });

  it("computes the effective role", () => {
    vi.stubEnv("ADMIN_EMAIL", "admin@example.com");
    expect(effectiveRole({ email: "admin@example.com", role: "guest" })).toBe(
      "admin",
    );
    expect(effectiveRole({ email: "x@y.com", role: "member" })).toBe("member");
    expect(effectiveRole({ email: "x@y.com", role: "owner" })).toBe("guest");
  });
});
