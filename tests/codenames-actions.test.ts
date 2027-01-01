import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/authz";
import { CodenamesError, type FullRoomState, type RoomSnapshot } from "@/lib/codenames/types";

const mocks = vi.hoisted(() => ({
  withRoomTransition: vi.fn(),
  loadRoomState: vi.fn(),
  getRoomMembership: vi.fn(),
  createRoom: vi.fn(),
  joinRoom: vi.fn(),
  leaveRoom: vi.fn(),
  listRooms: vi.fn(),
  getRoomForUser: vi.fn(),
  getUserAuthState: vi.fn(),
  applyRoomAction: vi.fn(),
  buildRoomSnapshot: vi.fn(),
  getOnlineUserIds: vi.fn(),
  publishRoomChanged: vi.fn(),
}));

vi.mock("@/lib/codenames/store", () => ({
  withRoomTransition: mocks.withRoomTransition,
  loadRoomState: mocks.loadRoomState,
  getRoomMembership: mocks.getRoomMembership,
  createRoom: mocks.createRoom,
  joinRoom: mocks.joinRoom,
  leaveRoom: mocks.leaveRoom,
  listRooms: mocks.listRooms,
  getRoomForUser: mocks.getRoomForUser,
  getUserAuthState: mocks.getUserAuthState,
}));

vi.mock("@/lib/codenames/transitions", () => ({
  applyRoomAction: mocks.applyRoomAction,
}));

vi.mock("@/lib/codenames/projection", () => ({
  buildRoomSnapshot: mocks.buildRoomSnapshot,
}));

vi.mock("@/lib/codenames/presence", () => ({
  getOnlineUserIds: mocks.getOnlineUserIds,
}));

vi.mock("@/lib/codenames/realtime", () => ({
  publishRoomChanged: mocks.publishRoomChanged,
}));

const actions = await import("@/lib/codenames/actions");

function user(role: SessionUser["role"] = "member", id = "u1"): SessionUser {
  return {
    id,
    email: `${id}@example.com`,
    name: id,
    nickname: null,
    image: null,
    role,
  };
}

function makeState(version = 1): FullRoomState {
  return {
    room: {
      id: "room-1",
      status: "waiting",
      version,
      createdAt: "2027-01-01T00:00:00.000Z",
      updatedAt: "2027-01-01T00:00:00.000Z",
    },
    players: [
      {
        userId: "u1",
        name: "u1",
        nickname: null,
        team: null,
        isSpymaster: false,
        isReady: false,
        joinedAt: "2027-01-01T00:00:00.000Z",
        hasLeft: false,
      },
    ],
    game: null,
  };
}

const snapshot = { roomId: "room-1", version: 1 } as RoomSnapshot;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.publishRoomChanged.mockResolvedValue(undefined);
  mocks.getUserAuthState.mockResolvedValue({
    email: "u1@example.com",
    role: "member",
  });
  mocks.loadRoomState.mockResolvedValue(makeState());
  mocks.withRoomTransition.mockImplementation(
    async (_roomId: string, transition: (state: FullRoomState) => FullRoomState) =>
      transition(makeState()),
  );
  mocks.applyRoomAction.mockImplementation((state: FullRoomState) => ({
    ...state,
    room: { ...state.room, version: state.room.version + 1 },
  }));
});

describe("performRoomAction", () => {
  it("loads online users, runs the locked transition, publishes, and returns next state", async () => {
    const online = new Set(["u1"]);
    mocks.getOnlineUserIds.mockResolvedValue(online);
    mocks.applyRoomAction.mockImplementation((state: FullRoomState) => ({
      ...state,
      room: { ...state.room, version: 2 },
    }));

    const next = await actions.performRoomAction(user(), "room-1", {
      type: "select_team",
      team: "red",
    });

    expect(mocks.getOnlineUserIds).toHaveBeenCalledWith("room-1");
    expect(mocks.withRoomTransition).toHaveBeenCalledWith(
      "room-1",
      expect.any(Function),
    );
    expect(mocks.applyRoomAction).toHaveBeenCalledWith(
      makeState(),
      { userId: "u1" },
      { type: "select_team", team: "red" },
      { onlineUserIds: online },
    );
    expect(mocks.publishRoomChanged).toHaveBeenCalledWith("room-1", 2);
    expect(next.room.version).toBe(2);
  });

  it("does not publish when the transition throws", async () => {
    mocks.getOnlineUserIds.mockResolvedValue(new Set());
    mocks.applyRoomAction.mockImplementation(() => {
      throw new CodenamesError("Not allowed", "FORBIDDEN");
    });

    await expect(
      actions.performRoomAction(user(), "room-1", { type: "agree" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.publishRoomChanged).not.toHaveBeenCalled();
  });

  it("does not publish when the store transition throws", async () => {
    mocks.getOnlineUserIds.mockResolvedValue(new Set());
    mocks.withRoomTransition.mockRejectedValue(
      new CodenamesError("Room not found", "NOT_FOUND"),
    );

    await expect(
      actions.performRoomAction(user(), "room-1", { type: "agree" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(mocks.publishRoomChanged).not.toHaveBeenCalled();
  });

  it("rejects guest actors without touching state", async () => {
    await expect(
      actions.performRoomAction(user("guest"), "room-1", { type: "agree" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.getUserAuthState).not.toHaveBeenCalled();
    expect(mocks.getOnlineUserIds).not.toHaveBeenCalled();
    expect(mocks.withRoomTransition).not.toHaveBeenCalled();
    expect(mocks.publishRoomChanged).not.toHaveBeenCalled();
  });

  it("reloads the current role and rejects a demoted or missing user", async () => {
    mocks.getUserAuthState.mockResolvedValueOnce({
      email: "u1@example.com",
      role: "guest",
    });
    await expect(
      actions.performRoomAction(user(), "room-1", { type: "agree" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    mocks.getUserAuthState.mockResolvedValueOnce(null);
    await expect(
      actions.performRoomAction(user(), "room-1", { type: "agree" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(mocks.getUserAuthState).toHaveBeenCalledWith("u1");
    expect(mocks.getOnlineUserIds).not.toHaveBeenCalled();
    expect(mocks.withRoomTransition).not.toHaveBeenCalled();
  });

  it("allows members after reloading their role", async () => {
    mocks.getUserAuthState.mockResolvedValueOnce({
      email: "u1@example.com",
      role: "member",
    });
    mocks.getOnlineUserIds.mockResolvedValueOnce(new Set(["u1"]));

    const next = await actions.performRoomAction(user(), "room-1", {
      type: "agree",
    });
    expect(next.room.version).toBe(2);
    expect(mocks.getUserAuthState).toHaveBeenCalledWith("u1");
    expect(mocks.withRoomTransition).toHaveBeenCalled();
  });

  it("degrades presence failures to an empty online set", async () => {
    mocks.getUserAuthState.mockResolvedValue({
      email: "u1@example.com",
      role: "member",
    });
    mocks.getOnlineUserIds.mockRejectedValue(new Error("redis down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const next = await actions.performRoomAction(user(), "room-1", {
      type: "agree",
    });
    expect(next.room.version).toBe(2);
    expect(mocks.applyRoomAction).toHaveBeenCalledWith(
      makeState(),
      { userId: "u1" },
      { type: "agree" },
      { onlineUserIds: new Set() },
    );
    errorSpy.mockRestore();
  });

  it("still returns the state if publishing fails", async () => {
    mocks.getOnlineUserIds.mockResolvedValue(new Set(["u1"]));
    mocks.publishRoomChanged.mockRejectedValue(new Error("redis down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const next = await actions.performRoomAction(user(), "room-1", {
      type: "agree",
    });
    expect(next.room.version).toBe(2);
    errorSpy.mockRestore();
  });
});

describe("getRoomSnapshotForUser", () => {
  it("returns null when the room or membership is missing", async () => {
    mocks.loadRoomState.mockResolvedValueOnce(null);
    mocks.getRoomMembership.mockResolvedValueOnce(null);
    await expect(
      actions.getRoomSnapshotForUser("u1", "room-1"),
    ).resolves.toBeNull();

    mocks.loadRoomState.mockResolvedValueOnce(makeState());
    mocks.getRoomMembership.mockResolvedValueOnce(null);
    await expect(
      actions.getRoomSnapshotForUser("u1", "room-1"),
    ).resolves.toBeNull();
    expect(mocks.buildRoomSnapshot).not.toHaveBeenCalled();
  });

  it("returns null when the membership has left", async () => {
    const state = makeState();
    state.players[0].hasLeft = true;
    mocks.loadRoomState.mockResolvedValueOnce(state);
    mocks.getRoomMembership.mockResolvedValueOnce({
      userId: "u1",
      team: null,
      isSpymaster: false,
      isReady: false,
    });
    await expect(
      actions.getRoomSnapshotForUser("u1", "room-1"),
    ).resolves.toBeNull();
    expect(mocks.buildRoomSnapshot).not.toHaveBeenCalled();
  });

  it("builds a role-filtered snapshot with online users", async () => {
    const state = makeState();
    const online = new Set(["u1"]);
    mocks.loadRoomState.mockResolvedValueOnce(state);
    mocks.getRoomMembership.mockResolvedValueOnce({
      userId: "u1",
      team: "red",
      isSpymaster: false,
      isReady: false,
    });
    mocks.getOnlineUserIds.mockResolvedValueOnce(online);
    mocks.buildRoomSnapshot.mockReturnValueOnce(snapshot);

    await expect(
      actions.getRoomSnapshotForUser("u1", "room-1"),
    ).resolves.toBe(snapshot);
    expect(mocks.buildRoomSnapshot).toHaveBeenCalledWith(state, {
      userId: "u1",
      onlineUserIds: online,
    });
  });

  it("still builds a snapshot when presence fails", async () => {
    const state = makeState();
    mocks.loadRoomState.mockResolvedValueOnce(state);
    mocks.getRoomMembership.mockResolvedValueOnce({
      userId: "u1",
      team: "red",
      isSpymaster: false,
      isReady: false,
    });
    mocks.getOnlineUserIds.mockRejectedValueOnce(new Error("redis down"));
    mocks.buildRoomSnapshot.mockReturnValueOnce(snapshot);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      actions.getRoomSnapshotForUser("u1", "room-1"),
    ).resolves.toBe(snapshot);
    expect(mocks.buildRoomSnapshot).toHaveBeenCalledWith(state, {
      userId: "u1",
      onlineUserIds: new Set(),
    });
    errorSpy.mockRestore();
  });
});

describe("room service wrappers", () => {
  it("creates a room and publishes its initial version", async () => {
    mocks.createRoom.mockResolvedValueOnce("room-new");
    await expect(actions.createCodenamesRoom("u1")).resolves.toBe("room-new");
    expect(mocks.createRoom).toHaveBeenCalledWith("u1");
    expect(mocks.publishRoomChanged).toHaveBeenCalledWith("room-new", 1);
  });

  it("joins a room and publishes the resulting version", async () => {
    const state = makeState(5);
    mocks.loadRoomState.mockResolvedValueOnce(state);
    await expect(
      actions.joinCodenamesRoom("room-1", "u1", "red"),
    ).resolves.toBe(state);
    expect(mocks.joinRoom).toHaveBeenCalledWith("room-1", "u1", "red");
    expect(mocks.publishRoomChanged).toHaveBeenCalledWith("room-1", 5);
  });

  it("leaves a room and publishes the updated version", async () => {
    const state = makeState(7);
    mocks.leaveRoom.mockResolvedValueOnce({ closed: false, reserved: true });
    mocks.loadRoomState.mockResolvedValueOnce(state);

    await expect(
      actions.leaveCodenamesRoom("room-1", "u1"),
    ).resolves.toEqual({ closed: false, reserved: true, state });
    expect(mocks.leaveRoom).toHaveBeenCalledWith("room-1", "u1");
    expect(mocks.publishRoomChanged).toHaveBeenCalledWith("room-1", 7);
  });

  it("publishes a close signal when leaving closes the room", async () => {
    mocks.leaveRoom.mockResolvedValueOnce({ closed: true, reserved: false });

    await expect(
      actions.leaveCodenamesRoom("room-1", "u1"),
    ).resolves.toEqual({ closed: true, reserved: false, state: null });
    expect(mocks.loadRoomState).not.toHaveBeenCalled();
    expect(mocks.publishRoomChanged).toHaveBeenCalledWith("room-1", 0);
  });

  it("re-exports the lobby read helpers", () => {
    expect(actions.getRoomForUser).toBe(mocks.getRoomForUser);
    expect(actions.listRooms).toBe(mocks.listRooms);
  });
});
