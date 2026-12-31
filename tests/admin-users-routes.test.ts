import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/admin/users/route";
import { PATCH } from "@/app/api/admin/users/[id]/route";
import type { SessionUser } from "@/lib/authz";
import type { UserSummary } from "@/lib/user-store";

const {
  getRequestUserMock,
  listUsersMock,
  findUserByIdMock,
  updateUserRoleMock,
} = vi.hoisted(() => ({
  getRequestUserMock: vi.fn(),
  listUsersMock: vi.fn(),
  findUserByIdMock: vi.fn(),
  updateUserRoleMock: vi.fn(),
}));

vi.mock("@/lib/authz", () => ({
  getRequestUser: getRequestUserMock,
}));

vi.mock("next/server", () => ({
  connection: vi.fn(async () => {}),
}));

vi.mock("@/lib/user-store", () => ({
  listUsers: listUsersMock,
  findUserById: findUserByIdMock,
  updateUserRole: updateUserRoleMock,
}));

function user(role: SessionUser["role"], id = `${role}-1`): SessionUser {
  return {
    id,
    email: `${role}@example.com`,
    name: role,
    nickname: null,
    image: null,
    role,
  };
}

function makeUserSummary(overrides: Partial<UserSummary> = {}): UserSummary {
  return {
    id: "u1",
    name: "Friend",
    email: "friend@example.com",
    role: "guest",
    createdAt: "2026-01-01T00:00:00.000Z",
    protected: false,
    ...overrides,
  };
}

function patchRequest(body: unknown) {
  return new Request("http://x/api/admin/users/u1", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("admin users routes", () => {
  beforeEach(() => {
    getRequestUserMock.mockReset();
    listUsersMock.mockReset();
    findUserByIdMock.mockReset();
    updateUserRoleMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("GET /api/admin/users", () => {
    it("returns 401 without a session and does not list", async () => {
      getRequestUserMock.mockResolvedValue(null);
      const response = await GET(new Request("http://x/api/admin/users"));
      expect(response.status).toBe(401);
      expect(listUsersMock).not.toHaveBeenCalled();
    });

    it("returns 403 for a member and does not list", async () => {
      getRequestUserMock.mockResolvedValue(user("member"));
      const response = await GET(new Request("http://x/api/admin/users"));
      expect(response.status).toBe(403);
      expect(listUsersMock).not.toHaveBeenCalled();
    });

    it("returns users for an admin", async () => {
      getRequestUserMock.mockResolvedValue(user("admin"));
      const users = [makeUserSummary()];
      listUsersMock.mockResolvedValue(users);
      const response = await GET(new Request("http://x/api/admin/users"));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ users });
    });
  });

  describe("PATCH /api/admin/users/[id]", () => {
    const params = { params: Promise.resolve({ id: "u1" }) };

    it("returns 401 without a session", async () => {
      getRequestUserMock.mockResolvedValue(null);
      const response = await PATCH(patchRequest({ role: "member" }), params);
      expect(response.status).toBe(401);
      expect(updateUserRoleMock).not.toHaveBeenCalled();
    });

    it("returns 403 for a member", async () => {
      getRequestUserMock.mockResolvedValue(user("member"));
      const response = await PATCH(patchRequest({ role: "member" }), params);
      expect(response.status).toBe(403);
      expect(updateUserRoleMock).not.toHaveBeenCalled();
    });

    it("returns 400 for an invalid role", async () => {
      getRequestUserMock.mockResolvedValue(user("admin"));
      const response = await PATCH(patchRequest({ role: "owner" }), params);
      expect(response.status).toBe(400);
      expect(findUserByIdMock).not.toHaveBeenCalled();
      expect(updateUserRoleMock).not.toHaveBeenCalled();
    });

    it("returns 400 for a missing role", async () => {
      getRequestUserMock.mockResolvedValue(user("admin"));
      const response = await PATCH(patchRequest({}), params);
      expect(response.status).toBe(400);
      expect(updateUserRoleMock).not.toHaveBeenCalled();
    });

    it("returns 400 for malformed JSON", async () => {
      getRequestUserMock.mockResolvedValue(user("admin"));
      const response = await PATCH(
        new Request("http://x/api/admin/users/u1", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: "{not json",
        }),
        params,
      );
      expect(response.status).toBe(400);
      expect(updateUserRoleMock).not.toHaveBeenCalled();
    });

    it("returns 404 when the user is missing", async () => {
      getRequestUserMock.mockResolvedValue(user("admin"));
      findUserByIdMock.mockResolvedValue(null);
      const response = await PATCH(patchRequest({ role: "member" }), params);
      expect(response.status).toBe(404);
      expect(updateUserRoleMock).not.toHaveBeenCalled();
    });

    it("returns 403 for a protected target and does not update", async () => {
      getRequestUserMock.mockResolvedValue(user("admin"));
      findUserByIdMock.mockResolvedValue(
        makeUserSummary({ id: "u1", protected: true, role: "admin" }),
      );
      const response = await PATCH(patchRequest({ role: "guest" }), params);
      expect(response.status).toBe(403);
      expect(updateUserRoleMock).not.toHaveBeenCalled();
    });

    it("updates a non-protected user's role for an admin", async () => {
      getRequestUserMock.mockResolvedValue(user("admin"));
      findUserByIdMock.mockResolvedValue(makeUserSummary());
      const updated = makeUserSummary({ role: "member" });
      updateUserRoleMock.mockResolvedValue(updated);

      const response = await PATCH(patchRequest({ role: "member" }), params);

      expect(response.status).toBe(200);
      expect(updateUserRoleMock).toHaveBeenCalledWith("u1", "member");
      expect(await response.json()).toEqual({ user: updated });
    });
  });
});
