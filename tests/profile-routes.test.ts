import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/authz";

const { getRequestUserMock, updateUserNicknameMock } = vi.hoisted(() => ({
  getRequestUserMock: vi.fn(),
  updateUserNicknameMock: vi.fn(),
}));

vi.mock("@/lib/authz", () => ({
  getRequestUser: getRequestUserMock,
}));

vi.mock("@/lib/user-store", () => ({
  updateUserNickname: updateUserNicknameMock,
}));

import { PATCH } from "@/app/api/profile/route";

function user(role: SessionUser["role"]): SessionUser {
  return {
    id: `${role}-1`,
    email: `${role}@example.com`,
    name: role,
    nickname: null,
    image: null,
    role,
  };
}

function request(body: unknown) {
  return new Request("http://x/api/profile", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  getRequestUserMock.mockReset();
  updateUserNicknameMock.mockReset();
  updateUserNicknameMock.mockResolvedValue(undefined);
});

describe("PATCH /api/profile", () => {
  it("rejects signed-out requests", async () => {
    getRequestUserMock.mockResolvedValue(null);
    const response = await PATCH(request({ nickname: "Nick" }));
    expect(response.status).toBe(401);
    expect(updateUserNicknameMock).not.toHaveBeenCalled();
  });

  it("rejects guests", async () => {
    getRequestUserMock.mockResolvedValue(user("guest"));
    const response = await PATCH(request({ nickname: "Nick" }));
    expect(response.status).toBe(403);
    expect(updateUserNicknameMock).not.toHaveBeenCalled();
  });

  it("allows members to set a nickname", async () => {
    getRequestUserMock.mockResolvedValue(user("member"));
    const response = await PATCH(request({ nickname: "  Nick  " }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ nickname: "Nick" });
    expect(updateUserNicknameMock).toHaveBeenCalledWith("member-1", "Nick");
  });

  it("clears the nickname when blank", async () => {
    getRequestUserMock.mockResolvedValue(user("member"));
    const response = await PATCH(request({ nickname: "   " }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ nickname: null });
    expect(updateUserNicknameMock).toHaveBeenCalledWith("member-1", null);
  });

  it("rejects invalid or overly long nicknames", async () => {
    getRequestUserMock.mockResolvedValue(user("member"));
    const missing = await PATCH(request({}));
    const wrongType = await PATCH(request({ nickname: 123 }));
    const tooLong = await PATCH(request({ nickname: "x".repeat(41) }));
    expect(missing.status).toBe(400);
    expect(wrongType.status).toBe(400);
    expect(tooLong.status).toBe(400);
    expect(updateUserNicknameMock).not.toHaveBeenCalled();
  });
});
