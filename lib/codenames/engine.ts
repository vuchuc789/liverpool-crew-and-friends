import {
  BLACK_AGENTS,
  BOARD_SIZE,
  NEUTRAL_AGENTS,
  OTHER_AGENTS,
  STARTING_AGENTS,
} from "@/lib/codenames/config";
import { CODEWORDS } from "@/lib/codenames/words";
import {
  CodenamesError,
  type CardColor,
  type Team,
} from "@/lib/codenames/types";

type Random = () => number;

function normalizedRandom(random: Random): number {
  const value = random();
  if (!Number.isFinite(value)) {
    return 0;
  }
  if (value <= 0) {
    return 0;
  }
  if (value >= 1) {
    return 1 - Number.EPSILON;
  }
  return value;
}

function shuffle<T>(items: readonly T[], random: Random = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(normalizedRandom(random) * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function otherTeam(team: Team): Team {
  return team === "red" ? "blue" : "red";
}

export function drawWords(random: Random = Math.random): string[] {
  return shuffle(CODEWORDS, random).slice(0, BOARD_SIZE);
}

export function drawMap(
  random: Random = Math.random,
): { startingTeam: Team; colors: CardColor[] } {
  const startingTeam: Team =
    normalizedRandom(random) < 0.5 ? "red" : "blue";
  const other = otherTeam(startingTeam);
  const colors: CardColor[] = [
    ...Array<CardColor>(STARTING_AGENTS).fill(startingTeam),
    ...Array<CardColor>(OTHER_AGENTS).fill(other),
    ...Array<CardColor>(NEUTRAL_AGENTS).fill("neutral"),
    ...Array<CardColor>(BLACK_AGENTS).fill("black"),
  ];
  return { startingTeam, colors: shuffle(colors, random) };
}

export function redrawWord(
  words: Array<string | null>,
  position: number,
  random: Random = Math.random,
): string[] {
  if (
    !Number.isInteger(position) ||
    position < 0 ||
    position >= words.length
  ) {
    throw new CodenamesError("Invalid card position", "BAD_REQUEST");
  }

  const used = new Set(
    words.filter((word): word is string => typeof word === "string"),
  );
  const available = CODEWORDS.filter((word) => !used.has(word));
  if (available.length === 0) {
    throw new CodenamesError("No unused codewords remain", "CONFLICT");
  }

  const next = [...words] as string[];
  const index = Math.floor(normalizedRandom(random) * available.length);
  next[position] = available[index];
  return next;
}

export function isValidClue(
  word: string,
  number: number,
  unrevealedWords: string[],
): boolean {
  if (typeof word !== "string") {
    return false;
  }
  const trimmed = word.trim();
  if (!trimmed || !/^\S+$/.test(trimmed)) {
    return false;
  }
  if (
    typeof number !== "number" ||
    !Number.isInteger(number) ||
    number < 1 ||
    number > 9
  ) {
    return false;
  }
  const lower = trimmed.toLowerCase();
  return !unrevealedWords.some(
    (boardWord) => boardWord.trim().toLowerCase() === lower,
  );
}

export type RevealResolution = {
  guessesUsed: number;
  turnEnds: boolean;
  gameOver: boolean;
  winnerTeam: Team | null;
};

export function resolveReveal(input: {
  activeTeam: Team;
  cardColor: CardColor;
  guessesUsed: number;
  clueNumber: number;
  ownAgentsRemainingBeforeReveal: number;
}): RevealResolution {
  const {
    activeTeam,
    cardColor,
    guessesUsed,
    clueNumber,
    ownAgentsRemainingBeforeReveal,
  } = input;
  const nextGuessesUsed = guessesUsed + 1;

  if (cardColor === "black") {
    return {
      guessesUsed: nextGuessesUsed,
      turnEnds: true,
      gameOver: true,
      winnerTeam: otherTeam(activeTeam),
    };
  }

  if (cardColor === activeTeam) {
    if (ownAgentsRemainingBeforeReveal - 1 <= 0) {
      return {
        guessesUsed: nextGuessesUsed,
        turnEnds: true,
        gameOver: true,
        winnerTeam: activeTeam,
      };
    }
    return {
      guessesUsed: nextGuessesUsed,
      turnEnds: nextGuessesUsed >= clueNumber + 1,
      gameOver: false,
      winnerTeam: null,
    };
  }

  return {
    guessesUsed: nextGuessesUsed,
    turnEnds: true,
    gameOver: false,
    winnerTeam: null,
  };
}

export function randomizeTeams(
  players: Array<{
    userId: string;
    joinedAt: string;
    isSpymaster: boolean;
  }>,
  random: Random = Math.random,
): Array<{ userId: string; team: Team; isSpymaster: boolean }> {
  const shuffled = shuffle(players, random);
  const redSize = Math.ceil(shuffled.length / 2);

  const assigned = shuffled.map((player, index) => ({
    userId: player.userId,
    team: (index < redSize ? "red" : "blue") as Team,
    isSpymaster: player.isSpymaster,
    joinedAt: player.joinedAt,
  }));

  for (const team of ["red", "blue"] as const) {
    const spymasters = assigned
      .filter((player) => player.team === team && player.isSpymaster)
      .sort((a, b) => {
        const joinedDiff =
          Date.parse(a.joinedAt) - Date.parse(b.joinedAt);
        if (joinedDiff !== 0 && !Number.isNaN(joinedDiff)) {
          return joinedDiff;
        }
        if (a.joinedAt !== b.joinedAt) {
          return a.joinedAt < b.joinedAt ? -1 : 1;
        }
        return a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0;
      });
    for (let i = 1; i < spymasters.length; i += 1) {
      spymasters[i].isSpymaster = false;
    }
  }

  return assigned.map(({ userId, team, isSpymaster }) => ({
    userId,
    team,
    isSpymaster,
  }));
}
