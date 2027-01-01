import { describe, expect, it } from "vitest";
import { BOARD_SIZE } from "@/lib/codenames/config";
import {
  drawMap,
  drawWords,
  isValidClue,
  randomizeTeams,
  redrawWord,
  resolveReveal,
} from "@/lib/codenames/engine";
import { CODEWORDS } from "@/lib/codenames/words";
import { CodenamesError } from "@/lib/codenames/types";

describe("CODEWORDS", () => {
  it("contains at least 300 unique lowercase ASCII words", () => {
    expect(CODEWORDS.length).toBeGreaterThanOrEqual(300);
    expect(new Set(CODEWORDS).size).toBe(CODEWORDS.length);
    for (const word of CODEWORDS) {
      expect(word).toMatch(/^[a-z]+$/);
    }
  });
});

describe("drawWords", () => {
  it("returns 25 unique words from CODEWORDS", () => {
    const words = drawWords(() => 0.42);
    expect(words).toHaveLength(BOARD_SIZE);
    expect(new Set(words).size).toBe(BOARD_SIZE);
    for (const word of words) {
      expect(CODEWORDS).toContain(word);
    }
  });
});

describe("drawMap", () => {
  it("assigns 9/8/7/1 counts with a red starting team when random returns 0", () => {
    const { startingTeam, colors } = drawMap(() => 0);
    expect(startingTeam).toBe("red");
    expect(colors).toHaveLength(BOARD_SIZE);
    expect(colors.every((color) => color !== null)).toBe(true);
    expect(colors.filter((color) => color === "red")).toHaveLength(9);
    expect(colors.filter((color) => color === "blue")).toHaveLength(8);
    expect(colors.filter((color) => color === "neutral")).toHaveLength(7);
    expect(colors.filter((color) => color === "black")).toHaveLength(1);
  });

  it("assigns a blue starting team when random returns 0.99", () => {
    const { startingTeam, colors } = drawMap(() => 0.99);
    expect(startingTeam).toBe("blue");
    expect(colors).toHaveLength(BOARD_SIZE);
    expect(colors.filter((color) => color === "blue")).toHaveLength(9);
    expect(colors.filter((color) => color === "red")).toHaveLength(8);
    expect(colors.filter((color) => color === "neutral")).toHaveLength(7);
    expect(colors.filter((color) => color === "black")).toHaveLength(1);
  });
});

describe("redrawWord", () => {
  it("replaces only the requested position with a word not already present", () => {
    const words = drawWords(() => 0.3);
    const original = [...words];
    const result = redrawWord(words, 7, () => 0.1);

    expect(result).toHaveLength(BOARD_SIZE);
    expect(result[7]).not.toBe(original[7]);
    expect(new Set(result).size).toBe(BOARD_SIZE);
    expect(CODEWORDS).toContain(result[7]);
    for (let i = 0; i < BOARD_SIZE; i += 1) {
      if (i !== 7) {
        expect(result[i]).toBe(original[i]);
      }
    }
  });

  it("throws CodenamesError for an invalid position", () => {
    const words = drawWords(() => 0.3);
    expect(() => redrawWord(words, -1)).toThrow(CodenamesError);
    expect(() => redrawWord(words, BOARD_SIZE)).toThrow(CodenamesError);
  });

  it("throws CodenamesError when no unused word remains", () => {
    const words = [...CODEWORDS];
    expect(() => redrawWord(words, 0)).toThrow(CodenamesError);
  });
});

describe("isValidClue", () => {
  it("accepts a single word with an integer number from 1 to 9", () => {
    expect(isValidClue("apple", 1, [])).toBe(true);
    expect(isValidClue("APPLE", 9, ["banana"])).toBe(true);
    expect(isValidClue("  apple  ", 2, ["banana"])).toBe(true);
  });

  it("rejects invalid words and numbers", () => {
    expect(isValidClue("two words", 1, [])).toBe(false);
    expect(isValidClue("", 1, [])).toBe(false);
    expect(isValidClue("   ", 1, [])).toBe(false);
    expect(isValidClue("apple", 0, [])).toBe(false);
    expect(isValidClue("apple", 10, [])).toBe(false);
    expect(isValidClue("apple", 1.5, [])).toBe(false);
  });

  it("rejects a word matching an unrevealed board word case-insensitively", () => {
    expect(isValidClue("apple", 1, ["APPLE", "banana"])).toBe(false);
    expect(isValidClue("APPLE", 1, ["apple"])).toBe(false);
  });
});

describe("resolveReveal", () => {
  it("continues the turn for a non-final own card under the guess limit", () => {
    expect(
      resolveReveal({
        activeTeam: "red",
        cardColor: "red",
        guessesUsed: 0,
        clueNumber: 2,
        ownAgentsRemainingBeforeReveal: 5,
      }),
    ).toEqual({
      guessesUsed: 1,
      turnEnds: false,
      gameOver: false,
      winnerTeam: null,
    });
  });

  it("ends the game when the active team reveals its last agent", () => {
    expect(
      resolveReveal({
        activeTeam: "blue",
        cardColor: "blue",
        guessesUsed: 0,
        clueNumber: 2,
        ownAgentsRemainingBeforeReveal: 1,
      }),
    ).toEqual({
      guessesUsed: 1,
      turnEnds: true,
      gameOver: true,
      winnerTeam: "blue",
    });
  });

  it("ends the turn when own card reaches the guess limit", () => {
    expect(
      resolveReveal({
        activeTeam: "red",
        cardColor: "red",
        guessesUsed: 2,
        clueNumber: 2,
        ownAgentsRemainingBeforeReveal: 4,
      }),
    ).toEqual({
      guessesUsed: 3,
      turnEnds: true,
      gameOver: false,
      winnerTeam: null,
    });
  });

  it("ends the turn on an other-team or neutral card", () => {
    for (const cardColor of ["blue", "neutral"] as const) {
      expect(
        resolveReveal({
          activeTeam: "red",
          cardColor,
          guessesUsed: 0,
          clueNumber: 2,
          ownAgentsRemainingBeforeReveal: 4,
        }),
      ).toEqual({
        guessesUsed: 1,
        turnEnds: true,
        gameOver: false,
        winnerTeam: null,
      });
    }
  });

  it("loses immediately on the black assassin card", () => {
    expect(
      resolveReveal({
        activeTeam: "red",
        cardColor: "black",
        guessesUsed: 0,
        clueNumber: 2,
        ownAgentsRemainingBeforeReveal: 4,
      }),
    ).toEqual({
      guessesUsed: 1,
      turnEnds: true,
      gameOver: true,
      winnerTeam: "blue",
    });
  });
});

describe("randomizeTeams", () => {
  it("assigns every player once with balanced team sizes", () => {
    const players = [
      { userId: "u1", joinedAt: "2027-01-01T00:00:01Z", isSpymaster: false },
      { userId: "u2", joinedAt: "2027-01-01T00:00:02Z", isSpymaster: true },
      { userId: "u3", joinedAt: "2027-01-01T00:00:03Z", isSpymaster: false },
      { userId: "u4", joinedAt: "2027-01-01T00:00:04Z", isSpymaster: false },
      { userId: "u5", joinedAt: "2027-01-01T00:00:05Z", isSpymaster: false },
    ];
    const result = randomizeTeams(players, () => 0.4);

    expect(result).toHaveLength(players.length);
    expect(new Set(result.map((p) => p.userId)).size).toBe(players.length);
    const redCount = result.filter((p) => p.team === "red").length;
    const blueCount = result.filter((p) => p.team === "blue").length;
    expect(Math.abs(redCount - blueCount)).toBeLessThanOrEqual(1);
    expect(result.find((p) => p.userId === "u2")?.isSpymaster).toBe(true);
  });

  it("keeps only the earliest-joined spymaster when two land on the same team", () => {
    const players = [
      {
        userId: "g1",
        joinedAt: "2027-01-01T00:00:03Z",
        isSpymaster: false,
      },
      {
        userId: "s-late",
        joinedAt: "2027-01-01T00:00:02Z",
        isSpymaster: true,
      },
      {
        userId: "s-early",
        joinedAt: "2027-01-01T00:00:01Z",
        isSpymaster: true,
      },
      {
        userId: "g2",
        joinedAt: "2027-01-01T00:00:04Z",
        isSpymaster: false,
      },
    ];
    const result = randomizeTeams(players, () => 0);
    const late = result.find((p) => p.userId === "s-late");
    const early = result.find((p) => p.userId === "s-early");

    expect(late?.team).toBe(early?.team);
    expect(early?.isSpymaster).toBe(true);
    expect(late?.isSpymaster).toBe(false);
  });

  it("preserves both spymaster flags when they land on different teams", () => {
    const players = [
      {
        userId: "s1",
        joinedAt: "2027-01-01T00:00:01Z",
        isSpymaster: true,
      },
      {
        userId: "s2",
        joinedAt: "2027-01-01T00:00:02Z",
        isSpymaster: true,
      },
      { userId: "g1", joinedAt: "2027-01-01T00:00:03Z", isSpymaster: false },
      { userId: "g2", joinedAt: "2027-01-01T00:00:04Z", isSpymaster: false },
    ];
    // Constant 0.5 with 4 players splits the spymasters across teams.
    const result = randomizeTeams(players, () => 0.5);
    const s1 = result.find((p) => p.userId === "s1");
    const s2 = result.find((p) => p.userId === "s2");

    expect(s1?.team).not.toBe(s2?.team);
    expect(s1?.isSpymaster).toBe(true);
    expect(s2?.isSpymaster).toBe(true);
  });
});
