import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
const headersMock = vi.fn();

vi.mock("@/lib/auth-server", () => ({
  getAuth: () => ({ api: { getSession } }),
}));

vi.mock("next/headers", () => ({
  headers: () => headersMock(),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));

import {
  getRequestUser,
  getSessionUser,
  requireAdmin,
  requireMember,
  requireUser,
  toSessionUser,
} from "@/lib/authz";

beforeEach(() => {
  getSession.mockReset();
  headersMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("toSessionUser", () => {
  it("returns null for null or undefined", () => {
    expect(toSessionUser(null)).toBeNull();
    expect(toSessionUser(undefined)).toBeNull();
  });

  it("maps a session user with defaults", () => {
    expect(
      toSessionUser({ user: { id: "u1", email: "A@B.com", name: "A" } }),
    ).toEqual({
      id: "u1",
      email: "a@b.com",
      name: "A",
      nickname: null,
      image: null,
      role: "guest",
    });
  });

  it("trims a nickname and maps blank nicknames to null", () => {
    expect(
      toSessionUser({
        user: { id: "u1", email: "a@b.com", name: "A", nickname: "  Nick  " },
      })?.nickname,
    ).toBe("Nick");
    expect(
      toSessionUser({
        user: { id: "u1", email: "a@b.com", name: "A", nickname: "   " },
      })?.nickname,
    ).toBeNull();
  });

  it("treats the protected admin email as admin regardless of stored role", () => {
    vi.stubEnv("ADMIN_EMAIL", "A@B.com");
    expect(
      toSessionUser({
        user: { id: "u1", email: "a@b.com", name: "A", role: "guest" },
      }),
    ).toEqual({
      id: "u1",
      email: "a@b.com",
      name: "A",
      nickname: null,
      image: null,
      role: "admin",
    });
  });
});

describe("getRequestUser", () => {
  it("passes request headers to getSession and maps the session", async () => {
    getSession.mockResolvedValue({
      user: {
        id: "u1",
        email: "A@B.com",
        name: "A",
        image: "https://img",
        role: "member",
      },
    });
    const request = new Request("http://x", { headers: { cookie: "x=y" } });

    await expect(getRequestUser(request)).resolves.toEqual({
      id: "u1",
      email: "a@b.com",
      name: "A",
      nickname: null,
      image: "https://img",
      role: "member",
    });
    expect(getSession).toHaveBeenCalledWith({ headers: request.headers });
  });

  it("returns null when there is no session", async () => {
    getSession.mockResolvedValue(null);
    await expect(getRequestUser(new Request("http://x"))).resolves.toBeNull();
  });
});

describe("getSessionUser", () => {
  it("passes next headers to getSession and maps the session", async () => {
    const headerStore = new Headers({ cookie: "x=y" });
    headersMock.mockResolvedValue(headerStore);
    getSession.mockResolvedValue({
      user: { id: "u1", email: "A@B.com", name: "A" },
    });

    await expect(getSessionUser()).resolves.toEqual({
      id: "u1",
      email: "a@b.com",
      name: "A",
      nickname: null,
      image: null,
      role: "guest",
    });
    expect(getSession).toHaveBeenCalledWith({ headers: headerStore });
  });
});

describe("requireUser", () => {
  it("redirects to /login when signed out", async () => {
    getSession.mockResolvedValue(null);
    await expect(requireUser()).rejects.toThrow("REDIRECT:/login");
  });

  it("returns any signed-in user including guests", async () => {
    getSession.mockResolvedValue({
      user: { id: "u1", email: "A@B.com", name: "A", role: "guest" },
    });
    await expect(requireUser()).resolves.toMatchObject({
      id: "u1",
      role: "guest",
    });
  });
});

describe("requireMember", () => {
  it("redirects to /login when signed out", async () => {
    getSession.mockResolvedValue(null);
    await expect(requireMember()).rejects.toThrow("REDIRECT:/login");
  });

  it("redirects guests to /pending", async () => {
    getSession.mockResolvedValue({
      user: { id: "u1", email: "A@B.com", name: "A", role: "guest" },
    });
    await expect(requireMember()).rejects.toThrow("REDIRECT:/pending");
  });

  it("returns members and admins", async () => {
    getSession.mockResolvedValue({
      user: { id: "u1", email: "A@B.com", name: "A", role: "member" },
    });
    await expect(requireMember()).resolves.toMatchObject({ role: "member" });

    getSession.mockResolvedValue({
      user: { id: "u2", email: "C@D.com", name: "C", role: "admin" },
    });
    await expect(requireMember()).resolves.toMatchObject({ role: "admin" });
  });
});

describe("requireAdmin", () => {
  it("redirects to /login when signed out", async () => {
    getSession.mockResolvedValue(null);
    await expect(requireAdmin()).rejects.toThrow("REDIRECT:/login");
  });

  it("redirects guests to /pending", async () => {
    getSession.mockResolvedValue({
      user: { id: "u1", email: "A@B.com", name: "A", role: "guest" },
    });
    await expect(requireAdmin()).rejects.toThrow("REDIRECT:/pending");
  });

  it("redirects members to /", async () => {
    getSession.mockResolvedValue({
      user: { id: "u1", email: "A@B.com", name: "A", role: "member" },
    });
    await expect(requireAdmin()).rejects.toThrow("REDIRECT:/");
  });

  it("returns admins", async () => {
    getSession.mockResolvedValue({
      user: { id: "u2", email: "C@D.com", name: "C", role: "admin" },
    });
    await expect(requireAdmin()).resolves.toMatchObject({ role: "admin" });
  });
});
