import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/authz";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(),
  getRequestUser: vi.fn(),
  getRoomMembership: vi.fn(),
  upgradeWebSocket: vi.fn(),
  attachSocket: vi.fn(),
}));

vi.mock("next/server", () => ({
  connection: mocks.connection,
}));

vi.mock("@/lib/authz", () => ({
  getRequestUser: mocks.getRequestUser,
}));

vi.mock("@/lib/codenames/store", () => ({
  getRoomMembership: mocks.getRoomMembership,
}));

vi.mock("@vercel/functions", () => ({
  upgradeWebSocket: mocks.upgradeWebSocket,
}));

vi.mock("@/lib/codenames/ws-hub", () => ({
  attachSocket: mocks.attachSocket,
  detachSocket: vi.fn(),
  handleSocketMessage: vi.fn(),
}));

const { GET } = await import("@/app/api/codenames/ws/route");

function user(role: SessionUser["role"], id = "u1"): SessionUser {
  return {
    id,
    email: `${id}@example.com`,
    name: id,
    nickname: null,
    image: null,
    role,
  };
}

function wsRequest(roomId?: string) {
  const query = roomId === undefined ? "" : `?roomId=${encodeURIComponent(roomId)}`;
  return new Request(`http://localhost/api/codenames/ws${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.connection.mockResolvedValue(undefined);
  mocks.attachSocket.mockResolvedValue(undefined);
  mocks.upgradeWebSocket.mockResolvedValue(
    new Response(null, { status: 204 }),
  );
});

describe("GET /api/codenames/ws", () => {
  it("returns 401 when signed out", async () => {
    mocks.getRequestUser.mockResolvedValue(null);

    const response = await GET(wsRequest("room-1"));

    expect(response.status).toBe(401);
    expect(mocks.connection).toHaveBeenCalled();
    expect(mocks.getRoomMembership).not.toHaveBeenCalled();
    expect(mocks.upgradeWebSocket).not.toHaveBeenCalled();
  });

  it("returns 403 for guests", async () => {
    mocks.getRequestUser.mockResolvedValue(user("guest"));

    const response = await GET(wsRequest("room-1"));

    expect(response.status).toBe(403);
    expect(mocks.getRoomMembership).not.toHaveBeenCalled();
    expect(mocks.upgradeWebSocket).not.toHaveBeenCalled();
  });

  it("returns 400 when roomId is missing", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));

    const response = await GET(wsRequest());

    expect(response.status).toBe(400);
    expect(mocks.getRoomMembership).not.toHaveBeenCalled();
    expect(mocks.upgradeWebSocket).not.toHaveBeenCalled();
  });

  it("returns 400 when roomId is blank", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));

    const response = await GET(wsRequest("   "));

    expect(response.status).toBe(400);
    expect(mocks.upgradeWebSocket).not.toHaveBeenCalled();
  });

  it("returns 403 for non-members", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.getRoomMembership.mockResolvedValue(null);

    const response = await GET(wsRequest("room-1"));

    expect(response.status).toBe(403);
    expect(mocks.getRoomMembership).toHaveBeenCalledWith("room-1", "u1");
    expect(mocks.upgradeWebSocket).not.toHaveBeenCalled();
  });

  it("returns 403 when the membership has left the room", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.getRoomMembership.mockResolvedValue({
      userId: "u1",
      team: "red",
      isSpymaster: false,
      isReady: false,
      hasLeft: true,
    });

    const response = await GET(wsRequest("room-1"));

    expect(response.status).toBe(403);
    expect(mocks.upgradeWebSocket).not.toHaveBeenCalled();
  });

  it.each(["member", "admin"] as const)(
    "upgrades an authenticated %s member and attaches the hub socket",
    async (role) => {
      const sessionUser = user(role);
      const order: string[] = [];
      mocks.connection.mockImplementation(async () => {
        order.push("connection");
      });
      mocks.getRequestUser.mockImplementation(async () => {
        order.push("auth");
        return sessionUser;
      });
      mocks.getRoomMembership.mockImplementation(async () => {
        order.push("membership");
        return {
          userId: sessionUser.id,
          team: "red",
          isSpymaster: false,
          isReady: true,
        };
      });
      mocks.upgradeWebSocket.mockImplementation(async () => {
        order.push("upgrade");
        return new Response(null, { status: 204 });
      });

      const response = await GET(wsRequest("room-1"));

      expect(response.status).toBe(204);
      expect(order).toEqual([
        "connection",
        "auth",
        "membership",
        "upgrade",
      ]);
      expect(mocks.upgradeWebSocket).toHaveBeenCalledTimes(1);
      expect(mocks.upgradeWebSocket).toHaveBeenCalledWith(
        expect.any(Function),
        { maxPayload: 16 * 1024 },
      );

      const handler = mocks.upgradeWebSocket.mock.calls[0][0] as (
        ws: unknown,
      ) => void;
      const fakeSocket = { readyState: 1 };
      handler(fakeSocket);

      expect(mocks.attachSocket).toHaveBeenCalledWith(
        fakeSocket,
        sessionUser,
        "room-1",
      );
    },
  );
});
