import { afterEach, describe, expect, it } from "vitest";
import { toRoomSummary } from "@/lib/codenames/store";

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
