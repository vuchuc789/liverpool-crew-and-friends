import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as login } from "@/app/api/admin/login/route";
import { POST as logout } from "@/app/api/admin/logout/route";
import { GET as session } from "@/app/api/admin/session/route";
import { createAdminSessionToken } from "@/lib/auth";

describe("admin auth routes", () => {
  beforeEach(() => {
    vi.stubEnv("ADMIN_SECRET", "test-secret");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects login with the wrong secret", async () => {
    const response = await login(
      new Request("http://x/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ secret: "wrong" }),
      }),
    );

    expect(response.status).toBe(401);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("logs in with the correct secret and sets the admin cookie", async () => {
    const response = await login(
      new Request("http://x/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ secret: "test-secret" }),
      }),
    );

    expect(response.status).toBe(200);
    const setCookie = response.headers.get("set-cookie");
    expect(setCookie).toContain("lcf_admin=");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain("Max-Age=604800");
  });

  it("logs out and expires the admin cookie", async () => {
    const response = await logout(new Request("http://x/api/admin/logout", { method: "POST" }));

    expect(response.status).toBe(200);
    const setCookie = response.headers.get("set-cookie");
    expect(setCookie).toContain("lcf_admin=");
    expect(setCookie).toContain("Max-Age=0");
  });

  it("reports session state from the admin cookie", async () => {
    const anonymous = await session(new Request("http://x/api/admin/session"));
    expect(anonymous.status).toBe(200);
    expect(await anonymous.json()).toEqual({ authenticated: false });

    const token = createAdminSessionToken("test-secret");
    const authenticated = await session(
      new Request("http://x/api/admin/session", {
        headers: { cookie: `lcf_admin=${token}` },
      }),
    );
    expect(authenticated.status).toBe(200);
    expect(await authenticated.json()).toEqual({ authenticated: true });
  });
});
