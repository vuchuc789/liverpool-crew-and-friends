import { afterEach, describe, expect, it, vi } from "vitest";
import { toUserSummary } from "@/lib/user-store";

const baseRow = {
  id: "u1",
  name: "Friend",
  email: "Friend@Example.com",
  role: "member",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

describe("user store", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("maps a row to a summary with normalized email", () => {
    vi.stubEnv("ADMIN_EMAIL", "");
    expect(toUserSummary(baseRow)).toEqual({
      id: "u1",
      name: "Friend",
      email: "friend@example.com",
      role: "member",
      createdAt: "2026-01-01T00:00:00.000Z",
      protected: false,
    });
  });

  it("treats the ADMIN_EMAIL user as a protected admin regardless of stored role", () => {
    vi.stubEnv("ADMIN_EMAIL", "admin@example.com");
    expect(
      toUserSummary({
        ...baseRow,
        email: " Admin@Example.com ",
        role: "guest",
      }),
    ).toEqual({
      id: "u1",
      name: "Friend",
      email: "admin@example.com",
      role: "admin",
      createdAt: "2026-01-01T00:00:00.000Z",
      protected: true,
    });
  });

  it("maps invalid stored roles to guest", () => {
    vi.stubEnv("ADMIN_EMAIL", "");
    expect(toUserSummary({ ...baseRow, role: "superadmin" }).role).toBe(
      "guest",
    );
  });
});
