import { describe, expect, it } from "vitest";
import { BOARD_SIZE } from "@/lib/codenames/config";
import {
  buildRoomSnapshot,
  canReveal,
  displayName,
} from "@/lib/codenames/projection";
import {
  CodenamesError,
  type CardColor,
  type FullRoomState,
  type RoomStatus,
  type Team,
} from "@/lib/codenames/types";

type Player = FullRoomState["players"][number];
type Card = NonNullable<FullRoomState["game"]>["cards"][number];
type Game = NonNullable<FullRoomState["game"]>;

function makePlayer(
  userId: string,
  team: Team | null,
  isSpymaster = false,
  overrides: Partial<Player> = {},
): Player {
  return {
    userId,
    name: `Name ${userId}`,
    nickname: null,
    team,
    isSpymaster,
    isReady: false,
    joinedAt: "2027-01-01T00:00:00.000Z",
    hasLeft: false,
    ...overrides,
  };
}

function colorForPosition(position: number): CardColor {
  if (position <= 8) return "red";
  if (position <= 16) return "blue";
  if (position <= 23) return "neutral";
  return "black";
}

function makeCards(
  overrides: Partial<Record<number, Partial<Card>>> = {},
): Card[] {
  return Array.from({ length: BOARD_SIZE }, (_, position) => ({
    position,
    word: `word-${position}`,
    color: colorForPosition(position),
    revealed: false,
    ...overrides[position],
  }));
}

function makeState(options: {
  status?: RoomStatus;
  players?: Player[];
  game?: Partial<Game> | null;
} = {}): FullRoomState {
  const status = options.status ?? "playing";
  const players = options.players ?? [
    makePlayer("red-spy", "red", true, { isReady: true }),
    makePlayer("red-guesser", "red"),
    makePlayer("blue-spy", "blue", true, { isReady: true }),
    makePlayer("blue-guesser", "blue"),
  ];
  const game: Game | null =
    options.game === null
      ? null
      : {
          id: "room-1:game:1",
          status,
          roundNumber: 1,
          startingTeam: "red",
          activeTeam: "red",
          clueWord: "fruit",
          clueNumber: 2,
          guessesUsed: 0,
          selectedPosition: 0,
          winnerTeam: null,
          version: 3,
          createdAt: "2027-01-01T00:00:00.000Z",
          startedAt: status === "waiting" ? null : "2027-01-01T00:01:00.000Z",
          finishedAt: status === "finished" ? "2027-01-01T00:05:00.000Z" : null,
          cards: makeCards(
            status === "waiting"
              ? {}
              : { 0: { color: "red", revealed: true } },
          ),
          agreements: [],
          ...options.game,
        };

  return {
    room: {
      id: "room-1",
      status,
      version: 7,
      createdAt: "2027-01-01T00:00:00.000Z",
      updatedAt: "2027-01-01T00:02:00.000Z",
    },
    players,
    game,
  };
}

describe("displayName", () => {
  it("prefers trimmed nickname, then falls back to name", () => {
    expect(displayName({ nickname: "  Nick  ", name: "Real Name" })).toBe("Nick");
    expect(displayName({ nickname: "   ", name: "Real Name" })).toBe("Real Name");
    expect(displayName({ nickname: null, name: "Real Name" })).toBe("Real Name");
  });
});

describe("buildRoomSnapshot", () => {
  it("throws FORBIDDEN for a non-member viewer", () => {
    const state = makeState();
    expect(() =>
      buildRoomSnapshot(state, {
        userId: "stranger",
        onlineUserIds: new Set(),
      }),
    ).toThrowError(CodenamesError);
    try {
      buildRoomSnapshot(state, {
        userId: "stranger",
        onlineUserIds: new Set(),
      });
      throw new Error("expected error");
    } catch (error) {
      expect(error).toBeInstanceOf(CodenamesError);
      expect((error as CodenamesError).code).toBe("FORBIDDEN");
    }
  });

  it("throws FORBIDDEN for a viewer who has left", () => {
    const state = makeState({
      players: [
        makePlayer("red-spy", "red", true),
        makePlayer("red-guesser", "red"),
        makePlayer("leaver", "blue", false, { hasLeft: true }),
      ],
    });
    expect(() =>
      buildRoomSnapshot(state, {
        userId: "leaver",
        onlineUserIds: new Set(["leaver"]),
      }),
    ).toThrowError(CodenamesError);
  });

  it("filters hidden information for a red guesser", () => {
    const state = makeState({
      game: {
        selectedPosition: 3,
        agreements: [
          { userId: "red-guesser", position: 3 },
          { userId: "blue-guesser", position: 3 },
        ],
      },
    });
    const online = new Set(["red-guesser", "blue-guesser"]);
    const snapshot = buildRoomSnapshot(state, {
      userId: "red-guesser",
      onlineUserIds: online,
    });

    expect(snapshot.roomId).toBe("room-1");
    expect(snapshot.status).toBe("playing");
    expect(snapshot.version).toBe(7);
    expect(snapshot.game).not.toBeNull();
    const game = snapshot.game!;
    expect(game.id).toBe("room-1:game:1");
    expect(game.roundNumber).toBe(1);
    expect(game.startingTeam).toBe("red");
    expect(game.activeTeam).toBe("red");
    expect(game.clueWord).toBe("fruit");
    expect(game.clueNumber).toBe(2);
    expect(game.guessesUsed).toBe(0);
    expect(game.selectedPosition).toBe(3);
    expect(game.winnerTeam).toBeNull();
    expect(game.map).toBeNull();
    expect(game.cards).toHaveLength(25);

    const revealed = game.cards.find((card) => card.position === 0)!;
    expect(revealed.color).toBe("red");
    expect(revealed.revealed).toBe(true);
    expect(revealed.word).toBe("word-0");

    for (const card of game.cards) {
      if (card.position === 0) continue;
      expect(card.color).toBeNull();
      expect(card.word).toBe(`word-${card.position}`);
    }

    expect(game.agreedUserIds).toEqual(["red-guesser"]);
    expect(game.canReveal).toBe(true);
    expect(snapshot.onlineUserIds.sort()).toEqual(["blue-guesser", "red-guesser"]);
    expect(snapshot.you).toEqual({
      userId: "red-guesser",
      team: "red",
      isSpymaster: false,
      isReady: false,
      agreed: true,
    });
    const self = snapshot.players.find((player) => player.userId === "red-guesser")!;
    expect(self.isSelf).toBe(true);
    expect(self.displayName).toBe("Name red-guesser");
    expect(self.online).toBe(true);
  });

  it("marks canReveal false until all online active guessers agree", () => {
    const state = makeState({
      players: [
        makePlayer("red-spy", "red", true),
        makePlayer("red-guesser", "red"),
        makePlayer("red-guesser-2", "red"),
        makePlayer("blue-guesser", "blue"),
      ],
      game: {
        selectedPosition: 3,
        agreements: [
          { userId: "red-guesser", position: 3 },
          { userId: "red-guesser-2", position: 3 },
        ],
      },
    });
    const online = new Set(["red-guesser", "red-guesser-2", "blue-guesser"]);

    expect(canReveal(state, online)).toBe(true);
    const bothAgreed = buildRoomSnapshot(state, {
      userId: "red-spy",
      onlineUserIds: online,
    });
    expect(bothAgreed.game!.canReveal).toBe(true);
    expect(bothAgreed.game!.agreedUserIds.sort()).toEqual([
      "red-guesser",
      "red-guesser-2",
    ]);

    const oneOnline = new Set(["red-guesser", "blue-guesser"]);
    expect(canReveal(state, oneOnline)).toBe(true);

    const missingAgreement = makeState({
      status: state.room.status,
      players: state.players,
      game: {
        ...state.game!,
        agreements: [{ userId: "red-guesser", position: 3 }],
      },
    });
    expect(canReveal(missingAgreement, online)).toBe(false);
    expect(
      buildRoomSnapshot(missingAgreement, {
        userId: "red-spy",
        onlineUserIds: online,
      }).game!.canReveal,
    ).toBe(false);

    // No online active guessers prevents reveal even with stored agreements.
    expect(canReveal(state, new Set(["blue-guesser"]))).toBe(false);
    expect(
      buildRoomSnapshot(state, {
        userId: "red-spy",
        onlineUserIds: new Set(["blue-guesser"]),
      }).game!.canReveal,
    ).toBe(false);
  });

  it("requires playing, clue, and selection for canReveal", () => {
    const online = new Set(["red-guesser"]);
    const base = makeState({
      game: {
        selectedPosition: 0,
        agreements: [{ userId: "red-guesser", position: 0 }],
      },
    });
    expect(canReveal(base, online)).toBe(true);

    const noClue = makeState({
      game: {
        clueWord: null,
        clueNumber: null,
        selectedPosition: 0,
        agreements: [{ userId: "red-guesser", position: 0 }],
      },
    });
    expect(canReveal(noClue, online)).toBe(false);

    const noSelection = makeState({
      game: {
        selectedPosition: null,
        agreements: [{ userId: "red-guesser", position: 0 }],
      },
    });
    expect(canReveal(noSelection, online)).toBe(false);

    const waiting = makeState({
      status: "waiting",
      game: {
        status: "waiting",
        selectedPosition: 0,
        agreements: [{ userId: "red-guesser", position: 0 }],
      },
    });
    expect(canReveal(waiting, online)).toBe(false);

    const finished = makeState({
      status: "finished",
      game: {
        status: "finished",
        winnerTeam: "blue",
        selectedPosition: 0,
        agreements: [{ userId: "red-guesser", position: 0 }],
      },
    });
    expect(canReveal(finished, online)).toBe(false);
  });

  it("lists left players but marks them offline and excluded from onlineUserIds", () => {
    const state = makeState({
      players: [
        makePlayer("red-spy", "red", true),
        makePlayer("red-guesser", "red"),
        makePlayer("leaver", "red", false, { hasLeft: true }),
      ],
    });
    const snapshot = buildRoomSnapshot(state, {
      userId: "red-spy",
      onlineUserIds: new Set(["red-guesser", "leaver", "extra"]),
    });
    const leaver = snapshot.players.find((player) => player.userId === "leaver")!;
    expect(leaver.hasLeft).toBe(true);
    expect(leaver.online).toBe(false);
    expect(snapshot.onlineUserIds).toEqual(["red-guesser"]);
    expect(snapshot.players.map((player) => player.userId)).toEqual([
      "red-spy",
      "red-guesser",
      "leaver",
    ]);
    expect(snapshot.players.find((p) => p.userId === "red-spy")!.online).toBe(
      false,
    );
  });

  it("shows full map and card colors to a red spymaster", () => {
    const state = makeState({
      game: {
        selectedPosition: 0,
        agreements: [{ userId: "red-guesser", position: 0 }],
      },
    });
    const snapshot = buildRoomSnapshot(state, {
      userId: "red-spy",
      onlineUserIds: new Set(["red-guesser"]),
    });
    expect(snapshot.you.isSpymaster).toBe(true);
    expect(snapshot.you.team).toBe("red");
    expect(snapshot.you.isReady).toBe(true);
    expect(snapshot.game!.map).toHaveLength(25);
    expect(snapshot.game!.map![9]).toBe("blue");
    expect(snapshot.game!.map![24]).toBe("black");
    for (const card of snapshot.game!.cards) {
      expect(card.color).toBe(colorForPosition(card.position));
    }
    expect(snapshot.game!.canReveal).toBe(true);
  });

  it("hides hidden information from the other team's guesser", () => {
    const state = makeState({
      game: {
        selectedPosition: 0,
        agreements: [{ userId: "red-guesser", position: 0 }],
      },
    });
    const snapshot = buildRoomSnapshot(state, {
      userId: "blue-guesser",
      onlineUserIds: new Set(["red-guesser", "blue-guesser"]),
    });
    expect(snapshot.you.team).toBe("blue");
    expect(snapshot.you.agreed).toBe(false);
    expect(snapshot.game!.map).toBeNull();
    expect(snapshot.game!.activeTeam).toBe("red");
    expect(snapshot.game!.clueWord).toBe("fruit");
    for (const card of snapshot.game!.cards) {
      expect(card.color).toBe(card.revealed ? "red" : null);
    }
    expect(snapshot.game!.canReveal).toBe(true);
  });

  it("shows the map to the other team's spymaster", () => {
    const state = makeState();
    const snapshot = buildRoomSnapshot(state, {
      userId: "blue-spy",
      onlineUserIds: new Set(["red-guesser", "blue-spy"]),
    });
    // A spymaster always sees the map, including the other team's spymaster.
    expect(snapshot.you.isSpymaster).toBe(true);
    expect(snapshot.you.team).toBe("blue");
    expect(snapshot.game!.map).toHaveLength(25);
    for (const card of snapshot.game!.cards) {
      expect(card.color).toBe(colorForPosition(card.position));
    }
  });

  it("projects waiting rooms with drawn map for spymasters and hidden map for guessers", () => {
    const state = makeState({
      status: "waiting",
      players: [
        makePlayer("red-spy", "red", true, { isReady: true }),
        makePlayer("red-guesser", "red"),
        makePlayer("blue-spy", "blue", true, { isReady: false }),
      ],
      game: {
        status: "waiting",
        activeTeam: null,
        clueWord: null,
        clueNumber: null,
        selectedPosition: null,
        agreements: [],
      },
    });
    const spySnapshot = buildRoomSnapshot(state, {
      userId: "red-spy",
      onlineUserIds: new Set(["red-spy", "red-guesser"]),
    });
    expect(spySnapshot.game!.map).toHaveLength(25);
    for (const card of spySnapshot.game!.cards) {
      expect(card.color).toBe(colorForPosition(card.position));
      expect(card.word).toBe(`word-${card.position}`);
    }
    expect(
      spySnapshot.players.map((player) => [player.userId, player.isReady]),
    ).toEqual([
      ["red-spy", true],
      ["red-guesser", false],
      ["blue-spy", false],
    ]);

    const guesserSnapshot = buildRoomSnapshot(state, {
      userId: "red-guesser",
      onlineUserIds: new Set(["red-spy", "red-guesser"]),
    });
    expect(guesserSnapshot.game!.map).toBeNull();
    for (const card of guesserSnapshot.game!.cards) {
      expect(card.color).toBeNull();
    }
    expect(guesserSnapshot.game!.canReveal).toBe(false);
  });

  it("projects waiting rooms before words and colors are drawn", () => {
    const cards = Array.from({ length: BOARD_SIZE }, (_, position) => ({
      position,
      word: null,
      color: null,
      revealed: false,
    }));
    const state = makeState({
      status: "waiting",
      players: [
        makePlayer("red-spy", "red", true),
        makePlayer("red-guesser", "red"),
      ],
      game: {
        status: "waiting",
        activeTeam: null,
        clueWord: null,
        clueNumber: null,
        selectedPosition: null,
        cards,
      },
    });
    const spySnapshot = buildRoomSnapshot(state, {
      userId: "red-spy",
      onlineUserIds: new Set(),
    });
    expect(spySnapshot.game!.map).toBeNull();
    for (const card of spySnapshot.game!.cards) {
      expect(card.word).toBeNull();
      expect(card.color).toBeNull();
    }
  });

  it("reveals full map and colors to all viewers once finished", () => {
    const state = makeState({
      status: "finished",
      game: {
        status: "finished",
        winnerTeam: "red",
        selectedPosition: null,
        agreements: [],
      },
    });
    for (const userId of ["red-guesser", "blue-guesser", "blue-spy"]) {
      const snapshot = buildRoomSnapshot(state, {
        userId,
        onlineUserIds: new Set([userId]),
      });
      expect(snapshot.game!.winnerTeam).toBe("red");
      expect(snapshot.game!.map).toEqual(
        Array.from({ length: BOARD_SIZE }, (_, i) => colorForPosition(i)),
      );
      for (const card of snapshot.game!.cards) {
        expect(card.color).toBe(colorForPosition(card.position));
      }
      expect(snapshot.game!.canReveal).toBe(false);
    }
  });

  it("projects a room with no game yet", () => {
    const state = makeState({ status: "waiting", game: null });
    const snapshot = buildRoomSnapshot(state, {
      userId: "red-guesser",
      onlineUserIds: new Set(["red-guesser"]),
    });
    expect(snapshot.game).toBeNull();
    expect(snapshot.you).toEqual({
      userId: "red-guesser",
      team: "red",
      isSpymaster: false,
      isReady: false,
      agreed: false,
    });
  });

  it("returns cards ordered by position and uses display names", () => {
    const state = makeState({
      players: [
        makePlayer("red-spy", "red", true, {
          name: "Spy Name",
          nickname: "  Spy Nick ",
        }),
        makePlayer("red-guesser", "red", false, {
          name: "Guesser Name",
          nickname: "   ",
        }),
      ],
      game: {
        cards: makeCards().reverse(),
      },
    });
    const snapshot = buildRoomSnapshot(state, {
      userId: "red-spy",
      onlineUserIds: new Set(["red-spy"]),
    });
    expect(snapshot.game!.cards.map((card) => card.position)).toEqual(
      Array.from({ length: BOARD_SIZE }, (_, i) => i),
    );
    const spy = snapshot.players.find((p) => p.userId === "red-spy")!;
    const guesser = snapshot.players.find((p) => p.userId === "red-guesser")!;
    expect(spy.displayName).toBe("Spy Nick");
    expect(guesser.displayName).toBe("Guesser Name");
  });
});
