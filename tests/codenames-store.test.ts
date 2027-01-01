import { afterEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => ({ getDb: vi.fn() }));

vi.mock("@/db", () => ({ getDb: dbMocks.getDb }));

const {
  getRoomForUser,
  getRoomMembership,
  joinRoom,
  leaveRoom,
  toRoomSummary,
} = await import("@/lib/codenames/store");

const ROOM_UUID = "00000000-0000-0000-0000-000000000001";

function makeSelectChain(getResult: () => unknown) {
  const chain: Record<string, unknown> = {};
  for (const method of [
    "from",
    "where",
    "for",
    "limit",
    "orderBy",
    "innerJoin",
    "groupBy",
  ]) {
    chain[method] = () => chain;
  }
  chain.then = (
    onFulfilled?: (value: unknown) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) => Promise.resolve(getResult()).then(onFulfilled, onRejected);
  return chain;
}

function makeUpdateChain(
  state: { values?: unknown },
  updates: unknown[],
) {
  const chain: Record<string, unknown> = {};
  chain.set = (values: unknown) => {
    state.values = values;
    return chain;
  };
  chain.where = () => {
    updates.push(state.values);
    return chain;
  };
  chain.then = (
    onFulfilled?: (value: unknown) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) => Promise.resolve(undefined).then(onFulfilled, onRejected);
  return chain;
}

function makeJoinTx(
  selectResults: unknown[],
  updates: unknown[] = [],
) {
  const queue = [...selectResults];
  return {
    execute: vi.fn(async () => undefined),
    select: vi.fn(() => makeSelectChain(() => queue.shift())),
    update: vi.fn(() => makeUpdateChain({}, updates)),
    insert: vi.fn(),
  };
}

const originalMaxPlayers = process.env.CODENAMES_MAX_PLAYERS;

afterEach(() => {
  if (originalMaxPlayers === undefined) {
    delete process.env.CODENAMES_MAX_PLAYERS;
  } else {
    process.env.CODENAMES_MAX_PLAYERS = originalMaxPlayers;
  }
});

describe("toRoomSummary", () => {
  it("maps room fields and clamps the player count to the configured max", () => {
    process.env.CODENAMES_MAX_PLAYERS = "6";
    const createdAt = new Date("2027-01-01T12:34:56.000Z");

    expect(
      toRoomSummary({
        id: "room-1",
        status: "playing",
        createdAt,
        playerCount: 9,
      }),
    ).toEqual({
      id: "room-1",
      status: "playing",
      playerCount: 6,
      maxPlayers: 6,
      createdAt: createdAt.toISOString(),
    });
  });

  it("keeps player counts within range", () => {
    process.env.CODENAMES_MAX_PLAYERS = "8";
    const createdAt = new Date("2027-01-01T00:00:00.000Z");

    expect(
      toRoomSummary({
        id: "room-2",
        status: "waiting",
        createdAt,
        playerCount: 3,
      }).playerCount,
    ).toBe(3);

    expect(
      toRoomSummary({
        id: "room-3",
        status: "finished",
        createdAt,
        playerCount: -2,
      }).playerCount,
    ).toBe(0);
  });

  it("clamps counts when the configured max is below the minimum", () => {
    process.env.CODENAMES_MAX_PLAYERS = "1";
    const summary = toRoomSummary({
      id: "room-4",
      status: "waiting",
      createdAt: new Date("2027-01-01T00:00:00.000Z"),
      playerCount: 5,
    });

    expect(summary.maxPlayers).toBe(4);
    expect(summary.playerCount).toBe(4);
  });
});


describe("getRoomForUser", () => {
  it("exposes whether the current membership has left and is reserved", async () => {
    const roomId = ROOM_UUID;
    dbMocks.getDb.mockReturnValue({
      select: () =>
        makeSelectChain(() => [
          { roomId, status: "playing", leftAt: new Date() },
        ]),
    });
    await expect(getRoomForUser("u1")).resolves.toEqual({
      roomId,
      status: "playing",
      hasLeft: true,
    });

    dbMocks.getDb.mockReturnValue({
      select: () =>
        makeSelectChain(() => [
          { roomId, status: "waiting", leftAt: null },
        ]),
    });
    await expect(getRoomForUser("u1")).resolves.toEqual({
      roomId,
      status: "waiting",
      hasLeft: false,
    });
  });
});

describe("room id validation", () => {
  it("returns not found for malformed room ids before touching Postgres", async () => {
    await expect(joinRoom("room-1", "u1")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(leaveRoom("room-1", "u1")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(getRoomMembership("room-1", "u1")).resolves.toBeNull();
    expect(dbMocks.getDb).not.toHaveBeenCalled();
  });
});

describe("joinRoom restore", () => {
  afterEach(() => {
    dbMocks.getDb.mockReset();
  });

  it("restores a reserved spymaster before capacity checks and keeps the seat when free", async () => {
    process.env.CODENAMES_MAX_PLAYERS = "4";
    const updates: unknown[] = [];
    const tx = makeJoinTx(
      [
        [{ id: ROOM_UUID, status: "playing", version: 3 }],
        [
          {
            roomId: ROOM_UUID,
            userId: "p1",
            team: "red",
            isSpymaster: true,
            isReady: true,
            joinedAt: new Date(),
            leftAt: new Date(),
          },
        ],
        [],
      ],
      updates,
    );
    dbMocks.getDb.mockReturnValue({
      transaction: (fn: (client: typeof tx) => Promise<void>) => fn(tx),
    });

    await expect(joinRoom(ROOM_UUID, "p1", "blue")).resolves.toBeUndefined();
    expect(tx.insert).not.toHaveBeenCalled();
    expect(updates[0]).toEqual({ leftAt: null, isSpymaster: true });
  });

  it("clears a restored spymaster flag when another active spymaster holds the team", async () => {
    const updates: unknown[] = [];
    const tx = makeJoinTx(
      [
        [{ id: ROOM_UUID, status: "waiting", version: 3 }],
        [
          {
            roomId: ROOM_UUID,
            userId: "p1",
            team: "red",
            isSpymaster: true,
            isReady: false,
            joinedAt: new Date(),
            leftAt: new Date(),
          },
        ],
        [{ userId: "p2" }],
      ],
      updates,
    );
    dbMocks.getDb.mockReturnValue({
      transaction: (fn: (client: typeof tx) => Promise<void>) => fn(tx),
    });

    await expect(joinRoom(ROOM_UUID, "p1")).resolves.toBeUndefined();
    expect(updates[0]).toEqual({ leftAt: null, isSpymaster: false });
  });
});
