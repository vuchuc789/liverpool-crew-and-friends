import { describe, expect, it } from "vitest";
import { BOARD_SIZE, MIN_PLAYERS } from "@/lib/codenames/config";
import { applyRoomAction } from "@/lib/codenames/transitions";
import {
  CodenamesError,
  type CardColor,
  type CodenamesAction,
  type CodenamesErrorCode,
  type FullRoomState,
  type RoomStatus,
  type Team,
} from "@/lib/codenames/types";

type Player = FullRoomState["players"][number];
type Card = NonNullable<FullRoomState["game"]>["cards"][number];
type Game = NonNullable<FullRoomState["game"]>;

let playerSequence = 0;

function makePlayer(
  userId: string,
  team: Team | null,
  isSpymaster = false,
  overrides: Partial<Player> = {},
): Player {
  playerSequence += 1;
  const seconds = String(playerSequence % 60).padStart(2, "0");
  return {
    userId,
    name: `Name ${userId}`,
    nickname: null,
    team,
    isSpymaster,
    isReady: false,
    joinedAt: `2027-01-01T00:00:${seconds}.000Z`,
    hasLeft: false,
    ...overrides,
  };
}

function makePlayers(): Player[] {
  return [
    makePlayer("p1", "red", true, { joinedAt: "2027-01-01T00:00:01.000Z" }),
    makePlayer("p2", "red", false, { joinedAt: "2027-01-01T00:00:02.000Z" }),
    makePlayer("p3", "blue", true, { joinedAt: "2027-01-01T00:00:03.000Z" }),
    makePlayer("p4", "blue", false, { joinedAt: "2027-01-01T00:00:04.000Z" }),
  ];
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
    word: `word${position}`,
    color: colorForPosition(position),
    revealed: false,
    ...overrides[position],
  }));
}

function blankCards(): Card[] {
  return Array.from({ length: BOARD_SIZE }, (_, position) => ({
    position,
    word: null,
    color: null,
    revealed: false,
  }));
}

function makeState(options: {
  roomStatus?: RoomStatus;
  gameStatus?: RoomStatus;
  players?: Player[];
  cards?: Card[];
  game?: Partial<Game> | null;
  roomVersion?: number;
  gameVersion?: number;
} = {}): FullRoomState {
  const roomStatus = options.roomStatus ?? "waiting";
  const gameStatus = options.gameStatus ?? roomStatus;
  const baseGame: Game = {
    id: "game-1",
    status: gameStatus,
    roundNumber: 1,
    startingTeam: "red",
    activeTeam: roomStatus === "waiting" ? null : "red",
    clueWord: null,
    clueNumber: null,
    guessesUsed: 0,
    selectedPosition: null,
    winnerTeam: roomStatus === "finished" ? "red" : null,
    version: options.gameVersion ?? 1,
    createdAt: "2027-01-01T00:00:00.000Z",
    startedAt:
      roomStatus === "waiting" ? null : "2027-01-01T00:01:00.000Z",
    finishedAt:
      roomStatus === "finished" ? "2027-01-01T00:02:00.000Z" : null,
    cards: options.cards ?? makeCards(),
    agreements: [],
  };

  let game: Game | null;
  if (options.game === null) {
    game = null;
  } else {
    game = {
      ...baseGame,
      ...(options.game ?? {}),
      status: options.game?.status ?? gameStatus,
      cards: options.game?.cards ?? baseGame.cards,
      agreements: options.game?.agreements ?? baseGame.agreements,
    };
  }

  return {
    room: {
      id: "room-1",
      status: roomStatus,
      version: options.roomVersion ?? 1,
      createdAt: "2027-01-01T00:00:00.000Z",
      updatedAt: "2027-01-01T00:00:00.000Z",
    },
    players: options.players ?? makePlayers(),
    game,
  };
}

function act(
  state: FullRoomState,
  actorId: string,
  action: CodenamesAction,
  options: { online?: string[]; random?: () => number } = {},
): FullRoomState {
  const online =
    options.online ??
    state.players.filter((player) => !player.hasLeft).map((p) => p.userId);
  return applyRoomAction(
    state,
    { userId: actorId },
    action,
    {
      onlineUserIds: new Set(online),
      random: options.random ?? (() => 0.5),
    },
  );
}

function expectCode(
  fn: () => unknown,
  code?: CodenamesErrorCode,
): CodenamesError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(CodenamesError);
    if (code) {
      expect((error as CodenamesError).code).toBe(code);
    }
    return error as CodenamesError;
  }
  throw new Error("Expected CodenamesError to be thrown");
}

function withAllReady(state: FullRoomState): FullRoomState {
  return {
    ...state,
    players: state.players.map((player) => ({ ...player, isReady: true })),
  };
}

describe("select_team", () => {
  it("lets a waiting member pick a team and resets both ready states", () => {
    const state = withAllReady(makeState());
    const result = act(state, "p2", { type: "select_team", team: "blue" });

    expect(result.players.find((p) => p.userId === "p2")?.team).toBe("blue");
    expect(result.players.every((p) => !p.isReady)).toBe(true);
    expect(result.room.version).toBe(state.room.version + 1);
    expect(result.game?.version).toBe((state.game?.version ?? 0) + 1);
    expect(state.players.find((p) => p.userId === "p2")?.team).toBe("red");
  });

  it("clears isSpymaster when switching teams but keeps it on the same team", () => {
    const state = makeState();
    const switched = act(state, "p1", { type: "select_team", team: "blue" });
    const spymaster = switched.players.find((p) => p.userId === "p1");
    expect(spymaster?.team).toBe("blue");
    expect(spymaster?.isSpymaster).toBe(false);

    const same = act(state, "p1", { type: "select_team", team: "red" });
    expect(same.players.find((p) => p.userId === "p1")?.isSpymaster).toBe(
      true,
    );
  });

  it("rejects team changes during playing or finished and invalid teams", () => {
    expectCode(
      () =>
        act(makeState({ roomStatus: "playing" }), "p2", {
          type: "select_team",
          team: "blue",
        }),
      "CONFLICT",
    );
    expectCode(
      () =>
        act(makeState({ roomStatus: "finished" }), "p2", {
          type: "select_team",
          team: "blue",
        }),
      "CONFLICT",
    );
    expectCode(
      () =>
        act(makeState(), "p2", {
          type: "select_team",
          team: "green" as Team,
        }),
      "BAD_REQUEST",
    );
    expectCode(
      () =>
        act(makeState(), "outsider", {
          type: "select_team",
          team: "blue",
        }),
      "FORBIDDEN",
    );
  });
});

describe("toggle_spymaster", () => {
  it("enables spymaster only on an owned team with a free seat", () => {
    const freeBlue = makeState({
      players: [
        makePlayer("p1", "red", true),
        makePlayer("p2", "red", false),
        makePlayer("p3", "blue", false),
        makePlayer("p4", "blue", false),
      ],
    });
    const result = act(withAllReady(freeBlue), "p3", {
      type: "toggle_spymaster",
      enabled: true,
    });
    expect(result.players.find((p) => p.userId === "p3")?.isSpymaster).toBe(
      true,
    );
    expect(result.players.every((p) => !p.isReady)).toBe(true);

    expectCode(
      () =>
        act(freeBlue, "p2", {
          type: "toggle_spymaster",
          enabled: true,
        }),
      "CONFLICT",
    );
  });

  it("rejects enabling without a team and disables own seat", () => {
    const unassigned = makeState({
      players: [
        makePlayer("p1", "red", true),
        makePlayer("p2", "red", false),
        makePlayer("p3", "blue", true),
        makePlayer("p4", null, false),
      ],
    });
    expectCode(
      () =>
        act(unassigned, "p4", {
          type: "toggle_spymaster",
          enabled: true,
        }),
      "BAD_REQUEST",
    );

    const state = withAllReady(makeState());
    const disabled = act(state, "p1", {
      type: "toggle_spymaster",
      enabled: false,
    });
    expect(disabled.players.find((p) => p.userId === "p1")?.isSpymaster).toBe(
      false,
    );
    expect(disabled.players.every((p) => !p.isReady)).toBe(true);
  });

  it("rejects spymaster toggles outside waiting", () => {
    expectCode(
      () =>
        act(makeState({ roomStatus: "playing" }), "p1", {
          type: "toggle_spymaster",
          enabled: false,
        }),
      "CONFLICT",
    );
  });
});

describe("randomize_teams", () => {
  it("shuffles waiting members into balanced teams, resolves spymaster conflicts, and resets readiness", () => {
    const players = [
      makePlayer("p1", "blue", true, {
        joinedAt: "2027-01-01T00:00:01.000Z",
      }),
      makePlayer("p2", "blue", true, {
        joinedAt: "2027-01-01T00:00:02.000Z",
      }),
      makePlayer("p3", "blue", true, {
        joinedAt: "2027-01-01T00:00:03.000Z",
      }),
      makePlayer("p4", "red", false, {
        joinedAt: "2027-01-01T00:00:04.000Z",
      }),
    ];
    const state = withAllReady(makeState({ players }));
    const result = act(state, "p1", { type: "randomize_teams" }, {
      random: () => 0,
    });

    const red = result.players.filter((p) => p.team === "red");
    const blue = result.players.filter((p) => p.team === "blue");
    expect(Math.abs(red.length - blue.length)).toBeLessThanOrEqual(1);
    expect(red.length + blue.length).toBe(4);
    for (const team of ["red", "blue"] as const) {
      const spymasters = result.players.filter(
        (p) => p.team === team && p.isSpymaster,
      );
      expect(spymasters.length).toBeLessThanOrEqual(1);
    }
    const redSpymasters = result.players.filter(
      (p) => p.team === "red" && p.isSpymaster,
    );
    const blueSpymasters = result.players.filter(
      (p) => p.team === "blue" && p.isSpymaster,
    );
    expect(redSpymasters.length + blueSpymasters.length).toBe(2);
    const keptIds = [...redSpymasters, ...blueSpymasters]
      .map((p) => p.userId)
      .sort();
    expect(keptIds).toEqual(["p2", "p1"].sort());
    expect(result.players.every((p) => !p.isReady)).toBe(true);
    expect(result.room.version).toBe(state.room.version + 1);
    expect(result.game?.version).toBe((state.game?.version ?? 0) + 1);
  });

  it("rejects randomize outside waiting", () => {
    expectCode(
      () => act(makeState({ roomStatus: "playing" }), "p1", {
        type: "randomize_teams",
      }),
      "CONFLICT",
    );
  });
});

describe("board draw actions", () => {
  it("draw_words fills all 25 words, keeps map, and resets readiness", () => {
    const state = withAllReady(
      makeState({ cards: blankCards(), game: { startingTeam: null } }),
    );
    const result = act(state, "p1", { type: "draw_words" });
    const cards = result.game?.cards ?? [];
    expect(cards).toHaveLength(BOARD_SIZE);
    expect(cards.every((card) => typeof card.word === "string")).toBe(true);
    expect(new Set(cards.map((card) => card.word)).size).toBe(BOARD_SIZE);
    expect(cards.every((card) => card.color === null)).toBe(true);
    expect(result.players.every((p) => !p.isReady)).toBe(true);
    expect(result.game?.version).toBe((state.game?.version ?? 0) + 1);
  });

  it("draw_map assigns the full 9/8/7/1 map and resets readiness", () => {
    const state = withAllReady(
      makeState({ cards: blankCards(), game: { startingTeam: null } }),
    );
    const result = act(state, "p3", { type: "draw_map" }, {
      random: () => 0,
    });
    const cards = result.game?.cards ?? [];
    expect(result.game?.startingTeam).toBe("red");
    expect(cards).toHaveLength(BOARD_SIZE);
    expect(cards.filter((c) => c.color === "red")).toHaveLength(9);
    expect(cards.filter((c) => c.color === "blue")).toHaveLength(8);
    expect(cards.filter((c) => c.color === "neutral")).toHaveLength(7);
    expect(cards.filter((c) => c.color === "black")).toHaveLength(1);
    expect(result.players.every((p) => !p.isReady)).toBe(true);
  });

  it("redraw_word replaces only the requested word and resets readiness", () => {
    const state = withAllReady(makeState());
    const before = state.game?.cards.find((c) => c.position === 7)?.word;
    const result = act(state, "p3", { type: "redraw_word", position: 7 });
    const cards = result.game?.cards ?? [];
    const after = cards.find((c) => c.position === 7)?.word;
    expect(after).not.toBe(before);
    expect(new Set(cards.map((c) => c.word)).size).toBe(BOARD_SIZE);
    for (const card of cards) {
      if (card.position !== 7) {
        expect(card.word).toBe(
          state.game?.cards.find((c) => c.position === card.position)?.word,
        );
      }
    }
    expect(result.players.every((p) => !p.isReady)).toBe(true);
  });

  it("rejects non-spymasters, playing rooms, and invalid redraw positions", () => {
    const waiting = makeState({ cards: blankCards() });
    for (const action of [
      { type: "draw_words" },
      { type: "draw_map" },
      { type: "redraw_word", position: 0 },
    ] satisfies CodenamesAction[]) {
      expectCode(() => act(waiting, "p2", action), "FORBIDDEN");
    }
    expectCode(
      () => act(makeState({ roomStatus: "playing" }), "p1", { type: "draw_words" }),
      "CONFLICT",
    );
    expectCode(
      () => act(makeState({ roomStatus: "playing" }), "p1", { type: "draw_map" }),
      "CONFLICT",
    );
    expectCode(
      () => act(makeState(), "p1", { type: "redraw_word", position: -1 }),
      "BAD_REQUEST",
    );
    expectCode(
      () => act(makeState(), "p1", { type: "redraw_word", position: BOARD_SIZE }),
      "BAD_REQUEST",
    );
    const revealed = makeState({
      cards: makeCards({ 0: { revealed: true } }),
    });
    expectCode(
      () => act(revealed, "p1", { type: "redraw_word", position: 0 }),
      "BAD_REQUEST",
    );
  });
});

describe("set_ready", () => {
  it("requires a spymaster in a waiting room", () => {
    const waiting = makeState();
    expectCode(
      () => act(waiting, "p2", { type: "set_ready", ready: true }),
      "FORBIDDEN",
    );
    expectCode(
      () =>
        act(makeState({ roomStatus: "playing" }), "p1", {
          type: "set_ready",
          ready: false,
        }),
      "CONFLICT",
    );
  });

  it("clears readiness when ready=false", () => {
    const state = makeState({
      players: makePlayers().map((p) =>
        p.userId === "p1" ? { ...p, isReady: true } : p,
      ),
    });
    const result = act(state, "p1", { type: "set_ready", ready: false });
    expect(result.players.find((p) => p.userId === "p1")?.isReady).toBe(false);
    expect(result.room.status).toBe("waiting");
  });

  it("rejects ready=true with an invalid roster or incomplete board", () => {
    const missingGuesser = makeState({
      players: [
        makePlayer("p1", "red", true),
        makePlayer("p2", "red", false),
        makePlayer("p3", "blue", true),
        makePlayer("p4", "red", false),
      ],
    });
    expectCode(
      () => act(missingGuesser, "p1", { type: "set_ready", ready: true }),
      "CONFLICT",
    );

    const missingSpymaster = makeState({
      players: [
        makePlayer("p1", "red", false),
        makePlayer("p2", "red", false),
        makePlayer("p3", "blue", false),
        makePlayer("p4", "blue", false),
      ],
    });
    expectCode(
      () => act(missingSpymaster, "p1", { type: "set_ready", ready: true }),
      "FORBIDDEN",
    );
    expectCode(
      () => act(missingSpymaster, "p3", { type: "set_ready", ready: true }),
      "FORBIDDEN",
    );

    const tooFew = makeState({
      players: [
        makePlayer("p1", "red", true),
        makePlayer("p2", "red", false),
        makePlayer("p3", "blue", false),
        makePlayer("p4", "blue", false),
      ].slice(0, MIN_PLAYERS - 1),
    });
    expectCode(
      () => act(tooFew, "p1", { type: "set_ready", ready: true }),
      "CONFLICT",
    );

    const missingWord = makeState({
      cards: makeCards({ 3: { word: null } }),
    });
    expectCode(
      () => act(missingWord, "p1", { type: "set_ready", ready: true }),
      "CONFLICT",
    );

    const missingColor = makeState({
      cards: makeCards({ 10: { color: null } }),
    });
    expectCode(
      () => act(missingColor, "p1", { type: "set_ready", ready: true }),
      "CONFLICT",
    );
  });

  it("starts the game when both spymasters are ready with a valid roster and board", () => {
    const oneReady = act(makeState(), "p1", { type: "set_ready", ready: true });
    expect(oneReady.room.status).toBe("waiting");
    expect(oneReady.players.find((p) => p.userId === "p1")?.isReady).toBe(true);

    const started = act(oneReady, "p3", { type: "set_ready", ready: true });
    expect(started.room.status).toBe("playing");
    expect(started.game?.status).toBe("playing");
    expect(started.game?.activeTeam).toBe("red");
    expect(started.game?.startedAt).toBeTruthy();
    expect(started.game?.cards.every((card) => !card.revealed)).toBe(true);
    expect(started.room.version).toBe(oneReady.room.version + 1);
    expect(started.game?.version).toBe((oneReady.game?.version ?? 0) + 1);
  });
});

describe("submit_clue", () => {
  it("stores a trimmed clue and resets turn state", () => {
    const state = makeState({
      roomStatus: "playing",
      game: {
        guessesUsed: 2,
        selectedPosition: 4,
        agreements: [{ userId: "p2", position: 4 }],
      },
    });
    const result = act(state, "p1", {
      type: "submit_clue",
      word: "  ocean  ",
      number: 2,
    });
    expect(result.game?.clueWord).toBe("ocean");
    expect(result.game?.clueNumber).toBe(2);
    expect(result.game?.guessesUsed).toBe(0);
    expect(result.game?.selectedPosition).toBeNull();
    expect(result.game?.agreements).toEqual([]);
    expect(result.room.version).toBe(state.room.version + 1);
  });

  it("rejects invalid clues, wrong actors, existing clues, and wrong status", () => {
    const playing = makeState({ roomStatus: "playing" });
    expectCode(
      () =>
        act(playing, "p1", {
          type: "submit_clue",
          word: "WORD5",
          number: 1,
        }),
      "BAD_REQUEST",
    );
    expectCode(
      () =>
        act(playing, "p1", {
          type: "submit_clue",
          word: "two words",
          number: 1,
        }),
      "BAD_REQUEST",
    );
    expectCode(
      () =>
        act(playing, "p1", {
          type: "submit_clue",
          word: "clue",
          number: 0,
        }),
      "BAD_REQUEST",
    );
    expectCode(
      () =>
        act(playing, "p1", {
          type: "submit_clue",
          word: "clue",
          number: 10,
        }),
      "BAD_REQUEST",
    );
    expectCode(
      () =>
        act(playing, "p3", {
          type: "submit_clue",
          word: "clue",
          number: 1,
        }),
      "FORBIDDEN",
    );
    expectCode(
      () =>
        act(playing, "p2", {
          type: "submit_clue",
          word: "clue",
          number: 1,
        }),
      "FORBIDDEN",
    );
    expectCode(
      () =>
        act(
          makeState({
            roomStatus: "playing",
            game: { clueWord: "already", clueNumber: 1 },
          }),
          "p1",
          { type: "submit_clue", word: "clue", number: 1 },
        ),
      "CONFLICT",
    );
    expectCode(
      () =>
        act(makeState(), "p1", {
          type: "submit_clue",
          word: "clue",
          number: 1,
        }),
      "CONFLICT",
    );
  });
});

describe("select_card", () => {
  it("lets an active-team guesser select an unrevealed card and clears agreements", () => {
    const state = makeState({
      roomStatus: "playing",
      game: {
        clueWord: "clue",
        clueNumber: 2,
        selectedPosition: 1,
        agreements: [{ userId: "p2", position: 1 }],
      },
    });
    const result = act(state, "p2", { type: "select_card", position: 5 });
    expect(result.game?.selectedPosition).toBe(5);
    expect(result.game?.agreements).toEqual([]);
    expect(result.room.version).toBe(state.room.version + 1);
    expect(result.game?.version).toBe((state.game?.version ?? 0) + 1);
  });

  it("rejects spymasters, other teams, missing clues, revealed cards, and bad positions", () => {
    const playing = makeState({
      roomStatus: "playing",
      game: { clueWord: "clue", clueNumber: 2 },
    });
    expectCode(
      () => act(playing, "p1", { type: "select_card", position: 0 }),
      "FORBIDDEN",
    );
    expectCode(
      () => act(playing, "p4", { type: "select_card", position: 0 }),
      "FORBIDDEN",
    );
    expectCode(
      () =>
        act(makeState({ roomStatus: "playing" }), "p2", {
          type: "select_card",
          position: 0,
        }),
      "CONFLICT",
    );
    const revealed = makeState({
      roomStatus: "playing",
      cards: makeCards({ 0: { revealed: true } }),
      game: { clueWord: "clue", clueNumber: 2 },
    });
    expectCode(
      () => act(revealed, "p2", { type: "select_card", position: 0 }),
      "CONFLICT",
    );
    expectCode(
      () => act(playing, "p2", { type: "select_card", position: 25 }),
      "BAD_REQUEST",
    );
    expectCode(
      () => act(playing, "p2", { type: "select_card", position: -1 }),
      "BAD_REQUEST",
    );
  });
});

describe("agree", () => {
  it("records an idempotent agreement for the current selection", () => {
    const state = makeState({
      roomStatus: "playing",
      game: {
        clueWord: "clue",
        clueNumber: 2,
        selectedPosition: 6,
      },
    });
    const agreed = act(state, "p2", { type: "agree" });
    expect(agreed.game?.agreements).toEqual([{ userId: "p2", position: 6 }]);
    const duplicate = act(agreed, "p2", { type: "agree" });
    expect(duplicate.game?.agreements).toEqual([{ userId: "p2", position: 6 }]);
    expect(duplicate.game?.version).toBe((agreed.game?.version ?? 0) + 1);
  });

  it("rejects agree without clue/selection and for wrong roles", () => {
    const withSelection = makeState({
      roomStatus: "playing",
      game: {
        clueWord: "clue",
        clueNumber: 2,
        selectedPosition: 3,
      },
    });
    expectCode(
      () => act(withSelection, "p1", { type: "agree" }),
      "FORBIDDEN",
    );
    expectCode(
      () => act(withSelection, "p4", { type: "agree" }),
      "FORBIDDEN",
    );
    expectCode(
      () =>
        act(
          makeState({ roomStatus: "playing" }),
          "p2",
          { type: "agree" },
        ),
      "CONFLICT",
    );
    expectCode(
      () =>
        act(
          makeState({
            roomStatus: "playing",
            game: { clueWord: "clue", clueNumber: 2 },
          }),
          "p2",
          { type: "agree" },
        ),
      "CONFLICT",
    );
  });
});

describe("reveal", () => {
  function activeState(overrides: Partial<Game> = {}): FullRoomState {
    return makeState({
      roomStatus: "playing",
      game: {
        clueWord: "clue",
        clueNumber: 2,
        selectedPosition: 0,
        agreements: [{ userId: "p2", position: 0 }],
        ...overrides,
      },
    });
  }

  it("reveals an own-team card, continues turn, and clears selection/agreements", () => {
    const state = activeState();
    const result = act(state, "p1", { type: "reveal" });
    expect(result.game?.cards.find((c) => c.position === 0)?.revealed).toBe(
      true,
    );
    expect(result.game?.guessesUsed).toBe(1);
    expect(result.game?.activeTeam).toBe("red");
    expect(result.game?.selectedPosition).toBeNull();
    expect(result.game?.agreements).toEqual([]);
    expect(result.game?.clueWord).toBe("clue");
    expect(result.room.status).toBe("playing");
    expect(result.game?.status).toBe("playing");
    expect(result.room.version).toBe(state.room.version + 1);
    expect(state.game?.cards.find((c) => c.position === 0)?.revealed).toBe(
      false,
    );
  });

  it("requires every connected active-team guesser to agree and at least one online", () => {
    const noAgreement = activeState({ agreements: [] });
    expectCode(() => act(noAgreement, "p1", { type: "reveal" }), "CONFLICT");

    const twoGuessers = makeState({
      roomStatus: "playing",
      players: [...makePlayers(), makePlayer("p5", "red", false)],
      game: {
        clueWord: "clue",
        clueNumber: 2,
        selectedPosition: 0,
        agreements: [{ userId: "p2", position: 0 }],
      },
    });
    expectCode(
      () =>
        act(twoGuessers, "p1", { type: "reveal" }, {
          online: ["p1", "p2", "p5", "p3", "p4"],
        }),
      "CONFLICT",
    );
    const withOffline = act(twoGuessers, "p1", { type: "reveal" }, {
      online: ["p1", "p2", "p3", "p4"],
    });
    expect(withOffline.game?.cards.find((c) => c.position === 0)?.revealed).toBe(
      true,
    );

    const nobodyOnline = activeState({
      agreements: [{ userId: "p2", position: 0 }],
    });
    expectCode(
      () => act(nobodyOnline, "p1", { type: "reveal" }, { online: ["p1"] }),
      "CONFLICT",
    );
  });

  it("ends the turn at the clue limit and resets turn state", () => {
    const state = activeState({ guessesUsed: 1, clueNumber: 1 });
    const result = act(state, "p1", { type: "reveal" });
    expect(result.game?.activeTeam).toBe("blue");
    expect(result.game?.clueWord).toBeNull();
    expect(result.game?.clueNumber).toBeNull();
    expect(result.game?.guessesUsed).toBe(0);
    expect(result.game?.selectedPosition).toBeNull();
    expect(result.game?.agreements).toEqual([]);
    expect(result.game?.cards.find((c) => c.position === 0)?.revealed).toBe(
      true,
    );
  });

  it("finishes the game with the active team winner when the last own agent is revealed", () => {
    const cards = makeCards();
    for (let position = 0; position < 8; position += 1) {
      cards[position] = { ...cards[position], revealed: true };
    }
    const state = makeState({
      roomStatus: "playing",
      cards,
      game: {
        clueWord: "clue",
        clueNumber: 2,
        selectedPosition: 8,
        agreements: [{ userId: "p2", position: 8 }],
      },
    });
    const result = act(state, "p1", { type: "reveal" });
    expect(result.room.status).toBe("finished");
    expect(result.game?.status).toBe("finished");
    expect(result.game?.winnerTeam).toBe("red");
    expect(result.game?.finishedAt).toBeTruthy();
    expect(result.game?.selectedPosition).toBeNull();
    expect(result.game?.agreements).toEqual([]);
  });

  it("switches turns on wrong-team and neutral cards", () => {
    for (const position of [9, 17]) {
      const state = activeState({
        selectedPosition: position,
        agreements: [{ userId: "p2", position }],
      });
      const result = act(state, "p1", { type: "reveal" });
      expect(result.game?.activeTeam).toBe("blue");
      expect(result.game?.clueWord).toBeNull();
      expect(result.game?.selectedPosition).toBeNull();
      expect(result.game?.agreements).toEqual([]);
      expect(result.game?.guessesUsed).toBe(0);
      expect(
        result.game?.cards.find((c) => c.position === position)?.revealed,
      ).toBe(true);
      expect(result.room.status).toBe("playing");
    }
  });

  it("finishes with the opposing winner on the assassin", () => {
    const state = activeState({
      selectedPosition: 24,
      agreements: [{ userId: "p2", position: 24 }],
    });
    const result = act(state, "p1", { type: "reveal" });
    expect(result.room.status).toBe("finished");
    expect(result.game?.status).toBe("finished");
    expect(result.game?.winnerTeam).toBe("blue");
    expect(result.game?.finishedAt).toBeTruthy();
    expect(result.game?.cards.find((c) => c.position === 24)?.revealed).toBe(
      true,
    );
  });

  it("rejects reveals by wrong actors or without clue/selection/guesser agreement", () => {
    const state = activeState();
    expectCode(() => act(state, "p2", { type: "reveal" }), "FORBIDDEN");
    expectCode(() => act(state, "p3", { type: "reveal" }), "FORBIDDEN");
    expectCode(
      () => act(activeState({ clueWord: null, clueNumber: null }), "p1", {
        type: "reveal",
      }),
      "CONFLICT",
    );
    expectCode(
      () => act(activeState({ selectedPosition: null }), "p1", {
        type: "reveal",
      }),
      "CONFLICT",
    );
    const agreementForOther = activeState({
      agreements: [{ userId: "p2", position: 1 }],
    });
    expectCode(
      () => act(agreementForOther, "p1", { type: "reveal" }),
      "CONFLICT",
    );
  });
});

describe("finish_turn", () => {
  it("clears turn state and switches active team", () => {
    const state = makeState({
      roomStatus: "playing",
      game: {
        clueWord: "clue",
        clueNumber: 2,
        guessesUsed: 1,
        selectedPosition: 4,
        agreements: [{ userId: "p2", position: 4 }],
      },
    });
    const result = act(state, "p1", { type: "finish_turn" });
    expect(result.game?.activeTeam).toBe("blue");
    expect(result.game?.clueWord).toBeNull();
    expect(result.game?.clueNumber).toBeNull();
    expect(result.game?.guessesUsed).toBe(0);
    expect(result.game?.selectedPosition).toBeNull();
    expect(result.game?.agreements).toEqual([]);
    expect(result.room.version).toBe(state.room.version + 1);
    expect(result.game?.version).toBe((state.game?.version ?? 0) + 1);
  });

  it("rejects without a clue, wrong team, or non-spymaster", () => {
    expectCode(
      () =>
        act(makeState({ roomStatus: "playing" }), "p1", {
          type: "finish_turn",
        }),
      "CONFLICT",
    );
    const withClue = makeState({
      roomStatus: "playing",
      game: { clueWord: "clue", clueNumber: 2 },
    });
    expectCode(
      () => act(withClue, "p3", { type: "finish_turn" }),
      "FORBIDDEN",
    );
    expectCode(
      () => act(withClue, "p2", { type: "finish_turn" }),
      "FORBIDDEN",
    );
  });
});

describe("play_again", () => {
  it("replaces the finished game with a fresh waiting round while keeping members and roles", () => {
    const state = makeState({
      roomStatus: "finished",
      roomVersion: 5,
      gameVersion: 7,
      players: makePlayers().map((p, index) => ({
        ...p,
        isReady: index < 2,
      })),
    });
    const result = act(state, "p2", { type: "play_again" });
    expect(result.room.status).toBe("waiting");
    expect(result.room.version).toBe(6);
    expect(result.game?.id).not.toBe(state.game?.id);
    expect(result.game?.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(result.game?.status).toBe("waiting");
    expect(result.game?.roundNumber).toBe(2);
    expect(result.game?.startingTeam).toBeNull();
    expect(result.game?.activeTeam).toBeNull();
    expect(result.game?.clueWord).toBeNull();
    expect(result.game?.clueNumber).toBeNull();
    expect(result.game?.guessesUsed).toBe(0);
    expect(result.game?.selectedPosition).toBeNull();
    expect(result.game?.winnerTeam).toBeNull();
    expect(result.game?.startedAt).toBeNull();
    expect(result.game?.finishedAt).toBeNull();
    expect(result.game?.agreements).toEqual([]);
    expect(result.game?.version).toBe(8);
    expect(result.game?.cards).toHaveLength(25);
    expect(
      result.game?.cards.every(
        (card) =>
          card.word === null && card.color === null && !card.revealed,
      ),
    ).toBe(true);
    expect(result.players.every((p) => !p.isReady)).toBe(true);
    expect(result.players.map((p) => [p.userId, p.team, p.isSpymaster])).toEqual(
      state.players.map((p) => [p.userId, p.team, p.isSpymaster]),
    );
    expect(state.room.status).toBe("finished");
    expect(state.game?.status).toBe("finished");
    expect(state.game?.id).toBe("game-1");
  });

  it("rejects non-members and games that are not finished", () => {
    expectCode(
      () => act(makeState({ roomStatus: "finished" }), "outsider", {
        type: "play_again",
      }),
      "FORBIDDEN",
    );
    expectCode(
      () => act(makeState({ roomStatus: "waiting" }), "p1", {
        type: "play_again",
      }),
      "CONFLICT",
    );
    expectCode(
      () => act(makeState({ roomStatus: "playing" }), "p1", {
        type: "play_again",
      }),
      "CONFLICT",
    );
  });
});

describe("spymaster seat reservation and membership", () => {
  it("keeps a left spymaster seat reserved across finish, rematch, and restore", () => {
    const players = makePlayers().map((p) =>
      p.userId === "p1" ? { ...p, hasLeft: true } : p,
    );
    const cards = makeCards().map((card, position) =>
      position === 0
        ? { ...card, color: "blue" as const, revealed: false }
        : { ...card, revealed: true },
    );
    const playing = makeState({
      roomStatus: "playing",
      players,
      game: {
        activeTeam: "blue",
        startingTeam: "blue",
        clueWord: "clue",
        clueNumber: 2,
        selectedPosition: 0,
        agreements: [{ userId: "p4", position: 0 }],
        cards,
      },
    });

    const finished = act(playing, "p3", { type: "reveal" });
    expect(finished.room.status).toBe("finished");
    expect(finished.game?.winnerTeam).toBe("blue");

    const rematch = act(finished, "p4", { type: "play_again" });
    expect(rematch.room.status).toBe("waiting");
    expect(rematch.players.find((p) => p.userId === "p1")?.isSpymaster).toBe(
      true,
    );

    expectCode(
      () =>
        act(rematch, "p2", {
          type: "toggle_spymaster",
          enabled: true,
        }),
      "CONFLICT",
    );

    const restored = {
      ...rematch,
      players: rematch.players.map((p) =>
        p.userId === "p1" ? { ...p, hasLeft: false, isReady: false } : p,
      ),
    };
    const activeRedSpymasters = restored.players.filter(
      (p) => !p.hasLeft && p.team === "red" && p.isSpymaster,
    );
    expect(activeRedSpymasters.map((p) => p.userId)).toEqual(["p1"]);
  });

  it("forbids non-spymasters while the spymaster is offline or has left, and no action changes the seat", () => {
    const players = makePlayers().map((p) =>
      p.userId === "p1" ? { ...p, hasLeft: true } : p,
    );
    const state = makeState({
      roomStatus: "playing",
      players,
      game: {
        clueWord: "clue",
        clueNumber: 2,
        selectedPosition: 0,
        agreements: [{ userId: "p2", position: 0 }],
      },
    });
    expectCode(
      () =>
        act(state, "p2", {
          type: "submit_clue",
          word: "another",
          number: 1,
        }),
      "FORBIDDEN",
    );
    expectCode(() => act(state, "p2", { type: "reveal" }), "FORBIDDEN");
    expectCode(() => act(state, "p2", { type: "finish_turn" }), "FORBIDDEN");
    expectCode(
      () =>
        act(state, "p2", {
          type: "toggle_spymaster",
          enabled: true,
        }),
      "CONFLICT",
    );
    expectCode(
      () =>
        act(state, "p2", {
          type: "select_team",
          team: "red",
        }),
      "CONFLICT",
    );

    const offlineSpymaster = makeState({
      roomStatus: "playing",
      game: {
        clueWord: "clue",
        clueNumber: 2,
        selectedPosition: 0,
        agreements: [{ userId: "p2", position: 0 }],
      },
    });
    const selected = act(
      offlineSpymaster,
      "p2",
      { type: "select_card", position: 3 },
      { online: ["p2", "p3", "p4"] },
    );
    const p1 = selected.players.find((p) => p.userId === "p1");
    expect(p1?.isSpymaster).toBe(true);
    expect(p1?.team).toBe("red");
    expectCode(
      () =>
        act(selected, "p2", {
          type: "submit_clue",
          word: "another",
          number: 1,
        }),
      "FORBIDDEN",
    );
  });
});
