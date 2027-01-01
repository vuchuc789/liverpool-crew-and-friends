import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/authz";
import { CodenamesError, type FullRoomState } from "@/lib/codenames/types";

type Listener = (...args: unknown[]) => void;

type RoomListener = (event: { roomId: string; version: number }) => void;

const mocks = vi.hoisted(() => ({
  loadRoomState: vi.fn(),
  registerConnection: vi.fn(),
  touchConnection: vi.fn(),
  unregisterConnection: vi.fn(),
  getOnlineUserIds: vi.fn(),
  subscribeToRoom: vi.fn(),
  publishRoomChanged: vi.fn(),
  performRoomAction: vi.fn(),
}));

vi.mock("@/lib/codenames/store", () => ({
  loadRoomState: mocks.loadRoomState,
}));

vi.mock("@/lib/codenames/presence", () => ({
  registerConnection: mocks.registerConnection,
  touchConnection: mocks.touchConnection,
  unregisterConnection: mocks.unregisterConnection,
  getOnlineUserIds: mocks.getOnlineUserIds,
}));

vi.mock("@/lib/codenames/realtime", () => ({
  subscribeToRoom: mocks.subscribeToRoom,
  publishRoomChanged: mocks.publishRoomChanged,
}));

vi.mock("@/lib/codenames/actions", () => ({
  performRoomAction: mocks.performRoomAction,
}));

const hub = await import("@/lib/codenames/ws-hub");

class FakeSocket {
  readyState = 1;
  sent: string[] = [];
  closed = false;
  listeners = new Map<string, Listener[]>();

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.closed = true;
    this.readyState = 3;
  }

  on(event: string, listener: Listener) {
    const existing = this.listeners.get(event) ?? [];
    existing.push(listener);
    this.listeners.set(event, existing);
    return this;
  }

  emit(event: string, ...args: unknown[]) {
    for (const listener of [...(this.listeners.get(event) ?? [])]) {
      listener(...args);
    }
  }

  frames(): Array<Record<string, unknown>> {
    return this.sent.map(
      (raw) => JSON.parse(raw) as Record<string, unknown>,
    );
  }

  lastState(): Record<string, unknown> {
    const states = this.frames().filter((frame) => frame.type === "state");
    return states[states.length - 1];
  }
}

function simulateCloseDuringAttach(ws: FakeSocket) {
  ws.readyState = 3;
  ws.emit("close");
}

function user(role: SessionUser["role"], id: string): SessionUser {
  return {
    id,
    email: `${id}@example.com`,
    name: id,
    nickname: null,
    image: null,
    role,
  };
}

function makeState(): FullRoomState {
  return {
    room: {
      id: "room-1",
      status: "playing",
      version: 3,
      createdAt: "2027-01-01T00:00:00.000Z",
      updatedAt: "2027-01-01T00:00:00.000Z",
    },
    players: [
      {
        userId: "spy",
        name: "Spy",
        nickname: null,
        team: "red",
        isSpymaster: true,
        isReady: true,
        joinedAt: "2027-01-01T00:00:00.000Z",
        hasLeft: false,
      },
      {
        userId: "guesser",
        name: "Guesser",
        nickname: null,
        team: "red",
        isSpymaster: false,
        isReady: true,
        joinedAt: "2027-01-01T00:00:01.000Z",
        hasLeft: false,
      },
    ],
    game: {
      id: "game-1",
      status: "playing",
      roundNumber: 1,
      startingTeam: "red",
      activeTeam: "red",
      clueWord: "fruit",
      clueNumber: 2,
      guessesUsed: 0,
      selectedPosition: null,
      winnerTeam: null,
      version: 2,
      createdAt: "2027-01-01T00:00:02.000Z",
      startedAt: "2027-01-01T00:00:02.000Z",
      finishedAt: null,
      cards: [
        { position: 0, word: "apple", color: "red", revealed: false },
        { position: 1, word: "pear", color: "black", revealed: false },
      ],
      agreements: [],
    },
  };
}

const originalRedisUrl = process.env.REDIS_URL;

let roomListeners: Map<string, Set<RoomListener>>;

beforeEach(() => {
  vi.clearAllMocks();
  roomListeners = new Map();
  process.env.REDIS_URL = "redis://localhost:6379";

  mocks.loadRoomState.mockResolvedValue(makeState());
  mocks.registerConnection.mockResolvedValue(undefined);
  mocks.touchConnection.mockResolvedValue(undefined);
  mocks.unregisterConnection.mockResolvedValue(undefined);
  mocks.getOnlineUserIds.mockResolvedValue(new Set(["spy", "guesser"]));
  mocks.publishRoomChanged.mockResolvedValue(undefined);
  mocks.performRoomAction.mockResolvedValue(makeState());

  mocks.subscribeToRoom.mockImplementation(
    (roomId: string, listener: RoomListener) => {
      let set = roomListeners.get(roomId);
      if (!set) {
        set = new Set();
        roomListeners.set(roomId, set);
      }
      set.add(listener);
      return () => {
        set?.delete(listener);
        if (set && set.size === 0) roomListeners.delete(roomId);
      };
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  if (originalRedisUrl === undefined) {
    delete process.env.REDIS_URL;
  } else {
    process.env.REDIS_URL = originalRedisUrl;
  }
});

function emitRoomEvent(roomId: string, version: number) {
  for (const listener of [...(roomListeners.get(roomId) ?? [])]) {
    listener({ roomId, version });
  }
}

describe("attachSocket", () => {
  it("registers presence, subscribes to the room, and sends an initial snapshot", async () => {
    const ws = new FakeSocket();
    await hub.attachSocket(ws as never, user("member", "spy"), "room-1");

    expect(mocks.registerConnection).toHaveBeenCalledWith(
      "room-1",
      "spy",
      expect.any(String),
    );
    expect(mocks.subscribeToRoom).toHaveBeenCalledWith(
      "room-1",
      expect.any(Function),
    );
    expect(roomListeners.get("room-1")?.size).toBe(1);

    const frame = ws.lastState();
    expect(frame.type).toBe("state");
    expect((frame.snapshot as Record<string, unknown>).roomId).toBe("room-1");
    // Spymaster sees the hidden map and unrevealed colors.
    const snapshot = frame.snapshot as {
      game: { map: unknown; cards: Array<{ color: unknown }> };
    };
    expect(snapshot.game.map).toEqual(["red", "black"]);
    expect(snapshot.game.cards[0].color).toBe("red");

    await hub.detachSocket(ws as never);
  });

  it("rejects guest sockets with an error frame and does not register them", async () => {
    const ws = new FakeSocket();
    await hub.attachSocket(ws as never, user("guest", "guest-1"), "room-1");

    expect(mocks.registerConnection).not.toHaveBeenCalled();
    expect(ws.frames()).toContainEqual(
      expect.objectContaining({ type: "error", code: "FORBIDDEN" }),
    );
    expect(ws.closed).toBe(true);
  });

  it("rejects non-members without registering presence or subscribing", async () => {
    const ws = new FakeSocket();
    await hub.attachSocket(
      ws as never,
      user("member", "outsider"),
      "room-1",
    );

    expect(mocks.registerConnection).not.toHaveBeenCalled();
    expect(mocks.subscribeToRoom).not.toHaveBeenCalled();
    expect(ws.frames()).toContainEqual({
      type: "error",
      code: "FORBIDDEN",
      message: "Not a room member",
    });
    expect(ws.closed).toBe(true);
  });

  it("rejects left/reserved members without registering presence or subscribing", async () => {
    const state = makeState();
    state.players[1].hasLeft = true;
    mocks.loadRoomState.mockResolvedValue(state);
    const ws = new FakeSocket();

    await hub.attachSocket(
      ws as never,
      user("member", "guesser"),
      "room-1",
    );

    expect(mocks.registerConnection).not.toHaveBeenCalled();
    expect(mocks.subscribeToRoom).not.toHaveBeenCalled();
    expect(ws.frames()).toContainEqual({
      type: "error",
      code: "FORBIDDEN",
      message: "Not a room member",
    });
    expect(ws.closed).toBe(true);
  });

  it("rejects a missing room without registering presence or subscribing", async () => {
    mocks.loadRoomState.mockResolvedValue(null);
    const ws = new FakeSocket();

    await hub.attachSocket(ws as never, user("member", "spy"), "room-1");

    expect(mocks.registerConnection).not.toHaveBeenCalled();
    expect(mocks.subscribeToRoom).not.toHaveBeenCalled();
    expect(ws.frames()).toContainEqual({
      type: "error",
      code: "NOT_FOUND",
      message: "Room not found",
    });
    expect(ws.closed).toBe(true);
  });

  it("aborts without leaking hub or presence state when closed while loading the room", async () => {
    let resolveLoad: (state: FullRoomState | null) => void = () => {};
    mocks.loadRoomState.mockImplementation(
      () =>
        new Promise<FullRoomState | null>((resolve) => {
          resolveLoad = resolve;
        }),
    );
    const ws = new FakeSocket();

    const attachPromise = hub.attachSocket(
      ws as never,
      user("member", "spy"),
      "room-1",
    );

    // The close listener must be registered before the first await settles.
    expect(ws.listeners.get("close")).toHaveLength(1);
    expect(ws.listeners.get("error")).toHaveLength(1);
    simulateCloseDuringAttach(ws);
    resolveLoad(makeState());
    await attachPromise;

    expect(mocks.registerConnection).not.toHaveBeenCalled();
    expect(mocks.subscribeToRoom).not.toHaveBeenCalled();
    expect(ws.sent).toHaveLength(0);
    expect(roomListeners.size).toBe(0);
  });

  it("unregisters presence and never broadcasts when closed while registering presence", async () => {
    let resolveRegister: () => void = () => {};
    mocks.registerConnection.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveRegister = resolve;
        }),
    );
    const ws = new FakeSocket();

    const attachPromise = hub.attachSocket(
      ws as never,
      user("member", "spy"),
      "room-1",
    );
    await vi.waitFor(() => {
      expect(mocks.registerConnection).toHaveBeenCalledTimes(1);
    });
    const connectionId = mocks.registerConnection.mock.calls[0][2] as string;

    simulateCloseDuringAttach(ws);
    resolveRegister();
    await attachPromise;

    expect(mocks.unregisterConnection).toHaveBeenCalledWith(
      "room-1",
      connectionId,
    );
    expect(mocks.subscribeToRoom).not.toHaveBeenCalled();
    expect(ws.sent).toHaveLength(0);
    expect(roomListeners.size).toBe(0);
  });
});

describe("broadcast", () => {
  it("sends role-filtered snapshots to sockets in the room", async () => {
    const spyWs = new FakeSocket();
    const guesserWs = new FakeSocket();

    await hub.attachSocket(spyWs as never, user("member", "spy"), "room-1");
    await hub.attachSocket(
      guesserWs as never,
      user("member", "guesser"),
      "room-1",
    );
    // One room-level subscription regardless of socket count.
    expect(mocks.subscribeToRoom).toHaveBeenCalledTimes(1);
    expect(roomListeners.get("room-1")?.size).toBe(1);

    spyWs.sent = [];
    guesserWs.sent = [];
    mocks.loadRoomState.mockClear();
    mocks.getOnlineUserIds.mockClear();

    emitRoomEvent("room-1", 4);

    await vi.waitFor(() => {
      expect(spyWs.sent.length).toBeGreaterThan(0);
      expect(guesserWs.sent.length).toBeGreaterThan(0);
    });
    // A single event fans out once, not once per socket.
    expect(mocks.loadRoomState).toHaveBeenCalledTimes(1);
    expect(mocks.getOnlineUserIds).toHaveBeenCalledTimes(1);
    expect(spyWs.sent).toHaveLength(1);
    expect(guesserWs.sent).toHaveLength(1);

    const spySnapshot = spyWs.lastState().snapshot as {
      game: { map: unknown; cards: Array<{ color: unknown }> };
    };
    const guesserSnapshot = guesserWs.lastState().snapshot as {
      game: { map: unknown; cards: Array<{ color: unknown }> };
    };

    expect(spySnapshot.game.map).toEqual(["red", "black"]);
    expect(spySnapshot.game.cards[1].color).toBe("black");

    expect(guesserSnapshot.game.map).toBeNull();
    expect(
      guesserSnapshot.game.cards.every((card) => card.color === null),
    ).toBe(true);

    await hub.detachSocket(spyWs as never);
    await hub.detachSocket(guesserWs as never);
  });

  it("still broadcasts snapshots when presence fails", async () => {
    const ws = new FakeSocket();
    await hub.attachSocket(ws as never, user("member", "spy"), "room-1");
    ws.sent = [];
    mocks.getOnlineUserIds.mockRejectedValue(new Error("redis down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    emitRoomEvent("room-1", 4);

    await vi.waitFor(() => {
      expect(ws.sent.length).toBeGreaterThan(0);
    });
    const snapshot = ws.lastState().snapshot as { onlineUserIds: string[] };
    expect(snapshot.onlineUserIds).toEqual([]);
    errorSpy.mockRestore();

    await hub.detachSocket(ws as never);
  });

  it("detaches and closes a socket when its snapshot is FORBIDDEN", async () => {
    const currentState = makeState();
    mocks.loadRoomState.mockImplementation(async () => currentState);
    const spyWs = new FakeSocket();
    const guesserWs = new FakeSocket();
    await hub.attachSocket(spyWs as never, user("member", "spy"), "room-1");
    await hub.attachSocket(
      guesserWs as never,
      user("member", "guesser"),
      "room-1",
    );
    const guesserConnectionId = mocks.registerConnection.mock.calls.find(
      (call) => call[1] === "guesser",
    )?.[2];
    mocks.unregisterConnection.mockClear();
    spyWs.sent = [];
    guesserWs.sent = [];

    // The guesser has left (e.g. via REST) while still holding a socket.
    currentState.players[1].hasLeft = true;
    emitRoomEvent("room-1", 4);

    await vi.waitFor(() => {
      expect(guesserWs.closed).toBe(true);
      expect(mocks.unregisterConnection).toHaveBeenCalledWith(
        "room-1",
        guesserConnectionId,
      );
    });
    expect(guesserWs.frames()).toContainEqual(
      expect.objectContaining({ type: "error", code: "FORBIDDEN" }),
    );
    expect(spyWs.closed).toBe(false);
    expect(roomListeners.get("room-1")?.size).toBe(1);

    await hub.detachSocket(spyWs as never);
    expect(roomListeners.size).toBe(0);
  });

  it("detaches and closes all sockets when the room is NOT_FOUND", async () => {
    const spyWs = new FakeSocket();
    const guesserWs = new FakeSocket();
    await hub.attachSocket(spyWs as never, user("member", "spy"), "room-1");
    await hub.attachSocket(
      guesserWs as never,
      user("member", "guesser"),
      "room-1",
    );
    expect(roomListeners.get("room-1")?.size).toBe(1);
    mocks.unregisterConnection.mockClear();
    spyWs.sent = [];
    guesserWs.sent = [];

    mocks.loadRoomState.mockResolvedValue(null);
    emitRoomEvent("room-1", 0);

    await vi.waitFor(() => {
      expect(spyWs.closed).toBe(true);
      expect(guesserWs.closed).toBe(true);
    });
    expect(mocks.unregisterConnection).toHaveBeenCalledTimes(2);
    for (const ws of [spyWs, guesserWs]) {
      expect(ws.frames()).toContainEqual(
        expect.objectContaining({ type: "error", code: "NOT_FOUND" }),
      );
    }
    // Subscription is cleaned up once the last socket is removed.
    expect(roomListeners.size).toBe(0);
  });
});

describe("handleSocketMessage", () => {
  it("validates and dispatches actions, and publishes through the action service", async () => {
    const ws = new FakeSocket();
    await hub.attachSocket(ws as never, user("member", "spy"), "room-1");
    ws.sent = [];

    mocks.performRoomAction.mockImplementation(async () => {
      await mocks.publishRoomChanged("room-1", 4);
      return makeState();
    });

    await hub.handleSocketMessage(
      ws as never,
      JSON.stringify({ type: "select_team", team: "red" }),
    );

    expect(mocks.performRoomAction).toHaveBeenCalledWith(
      expect.objectContaining({ id: "spy" }),
      "room-1",
      { type: "select_team", team: "red" },
    );
    expect(mocks.publishRoomChanged).toHaveBeenCalledWith("room-1", 4);

    await hub.detachSocket(ws as never);
  });

  it("broadcasts locally after a successful action without waiting for Redis", async () => {
    const ws = new FakeSocket();
    await hub.attachSocket(ws as never, user("member", "spy"), "room-1");
    ws.sent = [];

    await hub.handleSocketMessage(
      ws as never,
      JSON.stringify({ type: "select_team", team: "red" }),
    );

    expect(mocks.performRoomAction).toHaveBeenCalledTimes(1);
    const states = ws.frames().filter((frame) => frame.type === "state");
    expect(states.length).toBeGreaterThan(0);
    expect((states[states.length - 1].snapshot as { roomId: string }).roomId).toBe(
      "room-1",
    );

    await hub.detachSocket(ws as never);
  });

  it("accepts an action envelope", async () => {
    const ws = new FakeSocket();
    await hub.attachSocket(ws as never, user("member", "spy"), "room-1");

    await hub.handleSocketMessage(
      ws as never,
      JSON.stringify({ type: "action", action: { type: "agree" } }),
    );

    expect(mocks.performRoomAction).toHaveBeenCalledWith(
      expect.objectContaining({ id: "spy" }),
      "room-1",
      { type: "agree" },
    );

    await hub.detachSocket(ws as never);
  });

  it("sends error frames for invalid JSON and invalid actions without calling the service", async () => {
    const ws = new FakeSocket();
    await hub.attachSocket(ws as never, user("member", "spy"), "room-1");
    ws.sent = [];

    await hub.handleSocketMessage(ws as never, "{not json");
    await hub.handleSocketMessage(
      ws as never,
      JSON.stringify({ type: "not_a_real_action" }),
    );

    expect(mocks.performRoomAction).not.toHaveBeenCalled();
    const errors = ws.frames().filter((frame) => frame.type === "error");
    expect(errors).toHaveLength(2);
    for (const error of errors) {
      expect(error.code).toBe("BAD_REQUEST");
      expect(typeof error.message).toBe("string");
    }

    await hub.detachSocket(ws as never);
  });

  it("sends a CodenamesError frame when the action is rejected", async () => {
    const ws = new FakeSocket();
    await hub.attachSocket(ws as never, user("member", "spy"), "room-1");
    ws.sent = [];
    mocks.performRoomAction.mockRejectedValueOnce(
      new CodenamesError("Not your turn", "FORBIDDEN"),
    );

    await hub.handleSocketMessage(ws as never, JSON.stringify({ type: "agree" }));

    expect(ws.frames()).toContainEqual({
      type: "error",
      code: "FORBIDDEN",
      message: "Not your turn",
    });

    await hub.detachSocket(ws as never);
  });
});

describe("detachSocket", () => {
  it("unregisters presence and subscription, and broadcasts to remaining sockets", async () => {
    const spyWs = new FakeSocket();
    const guesserWs = new FakeSocket();
    await hub.attachSocket(spyWs as never, user("member", "spy"), "room-1");
    await hub.attachSocket(
      guesserWs as never,
      user("member", "guesser"),
      "room-1",
    );

    const spyConnectionId = mocks.registerConnection.mock.calls.find(
      (call) => call[1] === "spy",
    )?.[2];
    // Spy disconnect leaves only the guesser online.
    mocks.getOnlineUserIds.mockResolvedValue(new Set(["guesser"]));
    guesserWs.sent = [];

    await hub.detachSocket(spyWs as never);

    expect(mocks.unregisterConnection).toHaveBeenCalledWith(
      "room-1",
      spyConnectionId,
    );
    expect(roomListeners.get("room-1")?.size).toBe(1);

    await vi.waitFor(() => {
      expect(guesserWs.sent.length).toBeGreaterThan(0);
    });
    const snapshot = guesserWs.lastState().snapshot as {
      onlineUserIds: string[];
    };
    expect(snapshot.onlineUserIds).toEqual(["guesser"]);

    spyWs.sent = [];
    emitRoomEvent("room-1", 5);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(spyWs.sent).toHaveLength(0);

    await hub.detachSocket(guesserWs as never);
    expect(roomListeners.size).toBe(0);
  });

  it("touches connections and prunes presence on the heartbeat interval", async () => {
    vi.useFakeTimers();
    const ws = new FakeSocket();
    await hub.attachSocket(ws as never, user("member", "spy"), "room-1");
    mocks.touchConnection.mockClear();
    mocks.getOnlineUserIds.mockClear();

    await vi.advanceTimersByTimeAsync(10_000);

    expect(mocks.touchConnection).toHaveBeenCalledWith(
      "room-1",
      expect.any(String),
    );
    expect(mocks.getOnlineUserIds).toHaveBeenCalledWith("room-1");

    await hub.detachSocket(ws as never);
  });

  it("is idempotent for unknown or already detached sockets", async () => {
    const ws = new FakeSocket();
    await hub.attachSocket(ws as never, user("member", "spy"), "room-1");
    await hub.detachSocket(ws as never);
    const calls = mocks.unregisterConnection.mock.calls.length;
    await hub.detachSocket(ws as never);
    expect(mocks.unregisterConnection.mock.calls.length).toBe(calls);
  });
});
