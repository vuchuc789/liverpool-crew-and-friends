import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/authz";
import {
  CodenamesError,
  type RoomSnapshot,
  type RoomSummary,
} from "@/lib/codenames/types";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(),
  getRequestUser: vi.fn(),
  listRooms: vi.fn(),
  getRoomForUser: vi.fn(),
  createCodenamesRoom: vi.fn(),
  joinCodenamesRoom: vi.fn(),
  leaveCodenamesRoom: vi.fn(),
  getRoomSnapshotForUser: vi.fn(),
}));

vi.mock("next/server", () => ({
  connection: mocks.connection,
}));

vi.mock("@/lib/authz", () => ({
  getRequestUser: mocks.getRequestUser,
}));

vi.mock("@/lib/codenames/actions", () => ({
  listRooms: mocks.listRooms,
  getRoomForUser: mocks.getRoomForUser,
  createCodenamesRoom: mocks.createCodenamesRoom,
  joinCodenamesRoom: mocks.joinCodenamesRoom,
  leaveCodenamesRoom: mocks.leaveCodenamesRoom,
  getRoomSnapshotForUser: mocks.getRoomSnapshotForUser,
}));

const roomsRoute = await import("@/app/api/codenames/rooms/route");
const roomRoute = await import("@/app/api/codenames/rooms/[id]/route");
const joinRoute = await import("@/app/api/codenames/rooms/[id]/join/route");
const leaveRoute = await import("@/app/api/codenames/rooms/[id]/leave/route");

const { GET: listRoomsRoute, POST: createRoomRoute } = roomsRoute;
const { GET: getRoomRoute } = roomRoute;
const { POST: joinRoomRoute } = joinRoute;
const { POST: leaveRoomRoute } = leaveRoute;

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

function request(
  path: string,
  init: RequestInit = {},
): Request {
  return new Request(`http://localhost${path}`, init);
}

function postJson(path: string, body?: unknown): Request {
  if (body === undefined) {
    return request(path, { method: "POST" });
  }
  return request(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const ROOM_UUID = "00000000-0000-0000-0000-000000000001";

function roomParams(id = ROOM_UUID) {
  return { params: Promise.resolve({ id }) };
}

function makeSummary(overrides: Partial<RoomSummary> = {}): RoomSummary {
  return {
    id: "room-1",
    status: "waiting",
    playerCount: 2,
    maxPlayers: 10,
    createdAt: "2027-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeSnapshot(roomId = "room-1"): RoomSnapshot {
  return {
    roomId,
    status: "waiting",
    version: 1,
    players: [],
    you: {
      userId: "u1",
      team: null,
      isSpymaster: false,
      isReady: false,
      agreed: false,
    },
    onlineUserIds: ["u1"],
    game: null,
  };
}

let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.connection.mockResolvedValue(undefined);
});

afterEach(() => {
  consoleErrorSpy.mockRestore();
});

describe("GET /api/codenames/rooms", () => {
  it("returns 401 without a session", async () => {
    mocks.getRequestUser.mockResolvedValue(null);

    const response = await listRoomsRoute(request("/api/codenames/rooms"));

    expect(response.status).toBe(401);
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(mocks.listRooms).not.toHaveBeenCalled();
  });

  it("returns 403 for guests", async () => {
    mocks.getRequestUser.mockResolvedValue(user("guest"));

    const response = await listRoomsRoute(request("/api/codenames/rooms"));

    expect(response.status).toBe(403);
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(mocks.listRooms).not.toHaveBeenCalled();
  });

  it.each(["member", "admin"] as const)(
    "returns room summaries and the current room for a %s",
    async (role) => {
      const sessionUser = user(role);
      mocks.getRequestUser.mockResolvedValue(sessionUser);
      const rooms = [makeSummary()];
      mocks.listRooms.mockResolvedValue(rooms);
      mocks.getRoomForUser.mockResolvedValue({
        roomId: "room-1",
        status: "waiting",
        hasLeft: false,
      });

      const response = await listRoomsRoute(request("/api/codenames/rooms"));

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        rooms,
        currentRoomId: "room-1",
        currentRoomHasLeft: false,
      });
      expect(mocks.connection).toHaveBeenCalledTimes(1);
      expect(mocks.getRoomForUser).toHaveBeenCalledWith(sessionUser.id);
    },
  );

  it("returns null currentRoomId when the user is not in a room", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.listRooms.mockResolvedValue([]);
    mocks.getRoomForUser.mockResolvedValue(null);

    const response = await listRoomsRoute(request("/api/codenames/rooms"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      rooms: [],
      currentRoomId: null,
      currentRoomHasLeft: false,
    });
  });

  it("reports a reserved current room when the membership has left", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.listRooms.mockResolvedValue([
      makeSummary({ id: "room-1", playerCount: 10, maxPlayers: 10 }),
    ]);
    mocks.getRoomForUser.mockResolvedValue({
      roomId: "room-1",
      status: "playing",
      hasLeft: true,
    });

    const response = await listRoomsRoute(request("/api/codenames/rooms"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      rooms: [makeSummary({ id: "room-1", playerCount: 10, maxPlayers: 10 })],
      currentRoomId: "room-1",
      currentRoomHasLeft: true,
    });
  });

  it("runs connection before authentication", async () => {
    const order: string[] = [];
    mocks.connection.mockImplementation(async () => {
      order.push("connection");
    });
    mocks.getRequestUser.mockImplementation(async () => {
      order.push("auth");
      return null;
    });

    await listRoomsRoute(request("/api/codenames/rooms"));

    expect(order).toEqual(["connection", "auth"]);
  });

  it("returns a generic 500 on unexpected failures", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.listRooms.mockRejectedValue(new Error("database exploded"));

    const response = await listRoomsRoute(request("/api/codenames/rooms"));

    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body).toEqual({ error: "Internal server error" });
    expect(JSON.stringify(body)).not.toContain("database exploded");
  });
});

describe("POST /api/codenames/rooms", () => {
  it("returns 401 without a session", async () => {
    mocks.getRequestUser.mockResolvedValue(null);

    const response = await createRoomRoute(
      postJson("/api/codenames/rooms", {}),
    );

    expect(response.status).toBe(401);
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(mocks.createCodenamesRoom).not.toHaveBeenCalled();
  });

  it("returns 403 for guests", async () => {
    mocks.getRequestUser.mockResolvedValue(user("guest"));

    const response = await createRoomRoute(
      postJson("/api/codenames/rooms", {}),
    );

    expect(response.status).toBe(403);
    expect(mocks.createCodenamesRoom).not.toHaveBeenCalled();
  });

  it.each(["member", "admin"] as const)(
    "creates a room for a %s and returns 201",
    async (role) => {
      const sessionUser = user(role);
      mocks.getRequestUser.mockResolvedValue(sessionUser);
      mocks.createCodenamesRoom.mockResolvedValue("room-42");

      const response = await createRoomRoute(
        postJson("/api/codenames/rooms", {}),
      );

      expect(response.status).toBe(201);
      expect(await response.json()).toEqual({ roomId: "room-42" });
      expect(mocks.connection).toHaveBeenCalledTimes(1);
      expect(mocks.createCodenamesRoom).toHaveBeenCalledWith(sessionUser.id);
    },
  );

  it.each([
    ["CONFLICT", 409, "Room limit reached"],
    ["BAD_REQUEST", 400, "Bad request"],
    ["FORBIDDEN", 403, "Forbidden"],
    ["NOT_FOUND", 404, "Not found"],
  ] as const)(
    "maps CodenamesError %s to status %d",
    async (code, status, message) => {
      mocks.getRequestUser.mockResolvedValue(user("member"));
      mocks.createCodenamesRoom.mockRejectedValue(
        new CodenamesError(message, code),
      );

      const response = await createRoomRoute(
        postJson("/api/codenames/rooms", {}),
      );

      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error: message });
    },
  );

  it("returns a generic 500 on unexpected failures", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.createCodenamesRoom.mockRejectedValue(new Error("secret failure"));

    const response = await createRoomRoute(
      postJson("/api/codenames/rooms", {}),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Internal server error" });
  });
});

describe("GET /api/codenames/rooms/[id]", () => {
  it("returns 401 without a session", async () => {
    mocks.getRequestUser.mockResolvedValue(null);

    const response = await getRoomRoute(
      request("/api/codenames/rooms/room-1"),
      roomParams(),
    );

    expect(response.status).toBe(401);
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(mocks.getRoomSnapshotForUser).not.toHaveBeenCalled();
  });

  it("returns 403 for guests", async () => {
    mocks.getRequestUser.mockResolvedValue(user("guest"));

    const response = await getRoomRoute(
      request("/api/codenames/rooms/room-1"),
      roomParams(),
    );

    expect(response.status).toBe(403);
    expect(mocks.getRoomSnapshotForUser).not.toHaveBeenCalled();
  });

  it("returns 404 for a malformed room id without hitting the service", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));

    const response = await getRoomRoute(
      request("/api/codenames/rooms/room-1"),
      roomParams("room-1"),
    );

    expect(response.status).toBe(404);
    expect(mocks.getRoomSnapshotForUser).not.toHaveBeenCalled();
  });

  it.each(["member", "admin"] as const)(
    "returns the role-filtered snapshot for a %s",
    async (role) => {
      const sessionUser = user(role);
      mocks.getRequestUser.mockResolvedValue(sessionUser);
      const snapshot = makeSnapshot("room-1");
      mocks.getRoomSnapshotForUser.mockResolvedValue(snapshot);

      const response = await getRoomRoute(
        request("/api/codenames/rooms/room-1"),
        roomParams(ROOM_UUID),
      );

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ snapshot });
      expect(mocks.connection).toHaveBeenCalledTimes(1);
      expect(mocks.getRoomSnapshotForUser).toHaveBeenCalledWith(
        sessionUser.id,
        ROOM_UUID,
      );
    },
  );

  it("returns 404 when the room is missing or the user is not a member", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.getRoomSnapshotForUser.mockResolvedValue(null);

    const response = await getRoomRoute(
      request("/api/codenames/rooms/missing"),
      roomParams(ROOM_UUID),
    );

    expect(response.status).toBe(404);
  });

  it("maps CodenamesError statuses", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.getRoomSnapshotForUser.mockRejectedValue(
      new CodenamesError("Nope", "FORBIDDEN"),
    );

    const response = await getRoomRoute(
      request("/api/codenames/rooms/room-1"),
      roomParams(),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Nope" });
  });

  it("returns a generic 500 on unexpected failures", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.getRoomSnapshotForUser.mockRejectedValue(new Error("secret failure"));

    const response = await getRoomRoute(
      request("/api/codenames/rooms/room-1"),
      roomParams(),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Internal server error" });
  });
});

describe("POST /api/codenames/rooms/[id]/join", () => {
  it("returns 401 without a session", async () => {
    mocks.getRequestUser.mockResolvedValue(null);

    const response = await joinRoomRoute(
      postJson("/api/codenames/rooms/room-1/join"),
      roomParams(),
    );

    expect(response.status).toBe(401);
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(mocks.joinCodenamesRoom).not.toHaveBeenCalled();
  });

  it("returns 403 for guests", async () => {
    mocks.getRequestUser.mockResolvedValue(user("guest"));

    const response = await joinRoomRoute(
      postJson("/api/codenames/rooms/room-1/join"),
      roomParams(),
    );

    expect(response.status).toBe(403);
    expect(mocks.joinCodenamesRoom).not.toHaveBeenCalled();
  });

  it("returns 404 for a malformed room id without hitting the service", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));

    const response = await joinRoomRoute(
      postJson("/api/codenames/rooms/room-1/join"),
      roomParams("room-1"),
    );

    expect(response.status).toBe(404);
    expect(mocks.joinCodenamesRoom).not.toHaveBeenCalled();
  });

  it("joins without a body and returns a snapshot", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.joinCodenamesRoom.mockResolvedValue(null);
    const snapshot = makeSnapshot("room-1");
    mocks.getRoomSnapshotForUser.mockResolvedValue(snapshot);

    const response = await joinRoomRoute(
      postJson("/api/codenames/rooms/room-1/join"),
      roomParams(ROOM_UUID),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ snapshot });
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(mocks.joinCodenamesRoom).toHaveBeenCalledWith(
      ROOM_UUID,
      "u1",
      undefined,
    );
    expect(mocks.getRoomSnapshotForUser).toHaveBeenCalledWith("u1", ROOM_UUID);
  });

  it.each(["red", "blue"] as const)(
    "passes the requested %s team to the service",
    async (team) => {
      mocks.getRequestUser.mockResolvedValue(user("member"));
      mocks.joinCodenamesRoom.mockResolvedValue(null);
      mocks.getRoomSnapshotForUser.mockResolvedValue(makeSnapshot("room-1"));

      const response = await joinRoomRoute(
        postJson("/api/codenames/rooms/room-1/join", { team }),
        roomParams(ROOM_UUID),
      );

      expect(response.status).toBe(200);
      expect(mocks.joinCodenamesRoom).toHaveBeenCalledWith(
        ROOM_UUID,
        "u1",
        team,
      );
    },
  );

  it("accepts an empty JSON object body", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.joinCodenamesRoom.mockResolvedValue(null);
    mocks.getRoomSnapshotForUser.mockResolvedValue(makeSnapshot("room-1"));

    const response = await joinRoomRoute(
      postJson("/api/codenames/rooms/room-1/join", {}),
      roomParams(ROOM_UUID),
    );

    expect(response.status).toBe(200);
    expect(mocks.joinCodenamesRoom).toHaveBeenCalledWith(
      ROOM_UUID,
      "u1",
      undefined,
    );
  });

  it("returns { ok: true } when no snapshot is available after joining", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.joinCodenamesRoom.mockResolvedValue(null);
    mocks.getRoomSnapshotForUser.mockResolvedValue(null);

    const response = await joinRoomRoute(
      postJson("/api/codenames/rooms/room-1/join", {}),
      roomParams(ROOM_UUID),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it.each([
    ["invalid JSON", "{"],
    ["an array body", "[]"],
    ["a null body", "null"],
    ["a string body", '"red"'],
    ["an invalid team", JSON.stringify({ team: "green" })],
    ["a null team", JSON.stringify({ team: null })],
  ])("returns 400 for %s", async (_label, body) => {
    mocks.getRequestUser.mockResolvedValue(user("member"));

    const response = await joinRoomRoute(
      postJson("/api/codenames/rooms/room-1/join", body),
      roomParams(ROOM_UUID),
    );

    expect(response.status).toBe(400);
    expect(mocks.joinCodenamesRoom).not.toHaveBeenCalled();
  });

  it.each([
    ["BAD_REQUEST", 400, "Choose a team to join a game in progress"],
    ["CONFLICT", 409, "Room is full"],
    ["FORBIDDEN", 403, "Forbidden"],
    ["NOT_FOUND", 404, "Room not found"],
  ] as const)(
    "maps CodenamesError %s to status %d",
    async (code, status, message) => {
      mocks.getRequestUser.mockResolvedValue(user("member"));
      mocks.joinCodenamesRoom.mockRejectedValue(
        new CodenamesError(message, code),
      );

      const response = await joinRoomRoute(
        postJson("/api/codenames/rooms/room-1/join"),
        roomParams(ROOM_UUID),
      );

      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error: message });
    },
  );

  it("returns a generic 500 on unexpected failures", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.joinCodenamesRoom.mockRejectedValue(new Error("secret failure"));

    const response = await joinRoomRoute(
      postJson("/api/codenames/rooms/room-1/join"),
      roomParams(ROOM_UUID),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Internal server error" });
  });
});

describe("POST /api/codenames/rooms/[id]/leave", () => {
  it("returns 401 without a session", async () => {
    mocks.getRequestUser.mockResolvedValue(null);

    const response = await leaveRoomRoute(
      postJson("/api/codenames/rooms/room-1/leave"),
      roomParams(),
    );

    expect(response.status).toBe(401);
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(mocks.leaveCodenamesRoom).not.toHaveBeenCalled();
  });

  it("returns 403 for guests", async () => {
    mocks.getRequestUser.mockResolvedValue(user("guest"));

    const response = await leaveRoomRoute(
      postJson("/api/codenames/rooms/room-1/leave"),
      roomParams(),
    );

    expect(response.status).toBe(403);
    expect(mocks.leaveCodenamesRoom).not.toHaveBeenCalled();
  });

  it("returns 404 for a malformed room id without hitting the service", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));

    const response = await leaveRoomRoute(
      postJson("/api/codenames/rooms/room-1/leave"),
      roomParams("room-1"),
    );

    expect(response.status).toBe(404);
    expect(mocks.leaveCodenamesRoom).not.toHaveBeenCalled();
  });

  it.each([
    [true, { closed: true, reserved: false, state: null }],
    [false, { closed: false, reserved: true, state: null }],
  ] as const)(
    "returns closed=%s from the service",
    async (closed, result) => {
      mocks.getRequestUser.mockResolvedValue(user("member"));
      mocks.leaveCodenamesRoom.mockResolvedValue(result);

      const response = await leaveRoomRoute(
        postJson("/api/codenames/rooms/room-1/leave"),
        roomParams(ROOM_UUID),
      );

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ closed });
      expect(mocks.connection).toHaveBeenCalledTimes(1);
      expect(mocks.leaveCodenamesRoom).toHaveBeenCalledWith(ROOM_UUID, "u1");
    },
  );

  it.each([
    ["FORBIDDEN", 403, "Not a room member"],
    ["NOT_FOUND", 404, "Room not found"],
    ["CONFLICT", 409, "Conflict"],
    ["BAD_REQUEST", 400, "Bad request"],
  ] as const)(
    "maps CodenamesError %s to status %d",
    async (code, status, message) => {
      mocks.getRequestUser.mockResolvedValue(user("member"));
      mocks.leaveCodenamesRoom.mockRejectedValue(
        new CodenamesError(message, code),
      );

      const response = await leaveRoomRoute(
        postJson("/api/codenames/rooms/room-1/leave"),
        roomParams(ROOM_UUID),
      );

      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error: message });
    },
  );

  it("returns a generic 500 on unexpected failures", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.leaveCodenamesRoom.mockRejectedValue(new Error("secret failure"));

    const response = await leaveRoomRoute(
      postJson("/api/codenames/rooms/room-1/leave"),
      roomParams(ROOM_UUID),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Internal server error" });
  });
});
