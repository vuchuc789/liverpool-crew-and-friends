import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAuth } from "@/lib/auth-server";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "postgresql://user:pass@localhost:5432/test");
  vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(40));
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  vi.stubEnv("GOOGLE_CLIENT_ID", "google-id");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "google-secret");
  vi.stubEnv("FACEBOOK_CLIENT_ID", "facebook-id");
  vi.stubEnv("FACEBOOK_CLIENT_SECRET", "facebook-secret");
  vi.stubEnv("ADMIN_EMAIL", "admin@example.com");
});

describe("auth server", () => {
  it("returns the same lazy singleton instance on repeated calls", () => {
    expect(getAuth()).toBe(getAuth());
  });

  it("configures social providers and account linking", () => {
    const auth = getAuth();
    expect(auth.options.socialProviders?.google).toBeDefined();
    expect(auth.options.socialProviders?.facebook).toBeDefined();
    expect(auth.options.account?.accountLinking?.enabled).toBe(true);
    expect(auth.options.account?.accountLinking?.trustedProviders).toEqual(
      expect.arrayContaining(["google", "facebook"]),
    );
  });

  it("disables email and password login", () => {
    const auth = getAuth();
    expect(auth.options.emailAndPassword?.enabled).toBe(false);
  });

  it("adds a server-controlled role field defaulting to guest", () => {
    const auth = getAuth();
    const role = auth.options.user?.additionalFields?.role;
    expect(role).toMatchObject({ input: false, defaultValue: "guest" });
  });

  it("omits Facebook when its credentials are not configured", async () => {
    vi.resetModules();
    vi.stubEnv("FACEBOOK_CLIENT_ID", "");
    vi.stubEnv("FACEBOOK_CLIENT_SECRET", "");
    const { getAuth: getFreshAuth } = await import("@/lib/auth-server");
    const auth = getFreshAuth();
    expect(auth.options.socialProviders?.google).toBeDefined();
    expect(auth.options.socialProviders?.facebook).toBeUndefined();
    expect(auth.options.account?.accountLinking?.trustedProviders).toEqual([
      "google",
    ]);
  });
});
