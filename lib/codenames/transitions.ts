import { BOARD_SIZE, MIN_PLAYERS } from "@/lib/codenames/config";
import {
  drawMap,
  drawWords,
  isValidClue,
  otherTeam,
  randomizeTeams,
  redrawWord,
  resolveReveal,
} from "@/lib/codenames/engine";
import {
  CodenamesError,
  type CodenamesAction,
  type FullRoomState,
  type Team,
} from "@/lib/codenames/types";

export type TransitionContext = {
  onlineUserIds: ReadonlySet<string>;
  random?: () => number;
};

type Player = FullRoomState["players"][number];
type Game = NonNullable<FullRoomState["game"]>;
type Card = Game["cards"][number];

const CARD_COLORS: ReadonlySet<string> = new Set([
  "red",
  "blue",
  "neutral",
  "black",
]);

function nowIso(): string {
  return new Date().toISOString();
}

function cloneState(state: FullRoomState): FullRoomState {
  return {
    room: { ...state.room },
    players: state.players.map((player) => ({ ...player })),
    game: state.game
      ? {
          ...state.game,
          cards: state.game.cards.map((card) => ({ ...card })),
          agreements: state.game.agreements.map((agreement) => ({
            ...agreement,
          })),
        }
      : null,
  };
}

function bumpVersions(state: FullRoomState): FullRoomState {
  state.room.version += 1;
  state.room.updatedAt = nowIso();
  if (state.game) {
    state.game.version += 1;
  }
  return state;
}

function requireRoomPlayer(
  state: FullRoomState,
  actor: { userId: string },
): Player {
  const player = state.players.find(
    (candidate) => candidate.userId === actor.userId && !candidate.hasLeft,
  );
  if (!player) {
    throw new CodenamesError("Not a room member", "FORBIDDEN");
  }
  return player;
}

function requireGame(state: FullRoomState): Game {
  if (!state.game) {
    throw new CodenamesError("Game not found", "CONFLICT");
  }
  return state.game;
}

function requireWaiting(state: FullRoomState): void {
  if (state.room.status !== "waiting") {
    throw new CodenamesError("Room is not in the waiting state", "CONFLICT");
  }
}

function requirePlaying(state: FullRoomState): Game {
  const game = requireGame(state);
  if (state.room.status !== "playing" || game.status !== "playing") {
    throw new CodenamesError("Game is not in progress", "CONFLICT");
  }
  return game;
}

function requireSpymaster(
  state: FullRoomState,
  actor: { userId: string },
): Player {
  const player = requireRoomPlayer(state, actor);
  if (!player.isSpymaster || player.team === null) {
    throw new CodenamesError("Only a spymaster can perform this action", "FORBIDDEN");
  }
  return player;
}

function requireActiveSpymaster(
  state: FullRoomState,
  actor: { userId: string },
  game: Game,
): Player {
  const player = requireSpymaster(state, actor);
  if (game.activeTeam === null || player.team !== game.activeTeam) {
    throw new CodenamesError("Not the active team spymaster", "FORBIDDEN");
  }
  return player;
}

function requireActiveGuesser(
  state: FullRoomState,
  actor: { userId: string },
  game: Game,
): Player {
  const player = requireRoomPlayer(state, actor);
  if (
    game.activeTeam === null ||
    player.team !== game.activeTeam ||
    player.isSpymaster
  ) {
    throw new CodenamesError("Not an active team guesser", "FORBIDDEN");
  }
  return player;
}

function resetReady(players: Player[]): void {
  for (const player of players) {
    player.isReady = false;
  }
}

function resetTurnState(game: Game): void {
  game.clueWord = null;
  game.clueNumber = null;
  game.guessesUsed = 0;
  game.selectedPosition = null;
  game.agreements = [];
}

function findCard(game: Game, position: number): Card {
  if (
    !Number.isInteger(position) ||
    position < 0 ||
    position >= BOARD_SIZE
  ) {
    throw new CodenamesError("Invalid card position", "BAD_REQUEST");
  }
  const card = game.cards.find((candidate) => candidate.position === position);
  if (!card) {
    throw new CodenamesError("Invalid card position", "BAD_REQUEST");
  }
  return card;
}

function isValidRoster(state: FullRoomState): boolean {
  const activePlayers = state.players.filter((player) => !player.hasLeft);
  if (activePlayers.length < MIN_PLAYERS) {
    return false;
  }
  for (const team of ["red", "blue"] as const) {
    const spymasters = activePlayers.filter(
      (player) => player.team === team && player.isSpymaster,
    );
    const guessers = activePlayers.filter(
      (player) => player.team === team && !player.isSpymaster,
    );
    if (spymasters.length !== 1 || guessers.length < 1) {
      return false;
    }
  }
  return true;
}

function isValidBoard(game: Game): boolean {
  if (game.startingTeam !== "red" && game.startingTeam !== "blue") {
    return false;
  }
  if (game.cards.length !== BOARD_SIZE) {
    return false;
  }
  const positions = new Set<number>();
  for (const card of game.cards) {
    if (
      !Number.isInteger(card.position) ||
      card.position < 0 ||
      card.position >= BOARD_SIZE ||
      positions.has(card.position)
    ) {
      return false;
    }
    positions.add(card.position);
    if (typeof card.word !== "string" || card.word.trim() === "") {
      return false;
    }
    if (typeof card.color !== "string" || !CARD_COLORS.has(card.color)) {
      return false;
    }
  }
  return positions.size === BOARD_SIZE;
}

function selectTeam(
  state: FullRoomState,
  actor: { userId: string },
  team: Team,
): FullRoomState {
  const player = requireRoomPlayer(state, actor);
  if (team !== "red" && team !== "blue") {
    throw new CodenamesError("Invalid team", "BAD_REQUEST");
  }
  requireWaiting(state);
  if (player.team !== team) {
    player.team = team;
    player.isSpymaster = false;
  }
  resetReady(state.players);
  return bumpVersions(state);
}

function toggleSpymaster(
  state: FullRoomState,
  actor: { userId: string },
  enabled: boolean,
): FullRoomState {
  const player = requireRoomPlayer(state, actor);
  requireWaiting(state);
  if (enabled) {
    if (player.team === null) {
      throw new CodenamesError(
        "Choose a team before becoming spymaster",
        "BAD_REQUEST",
      );
    }
    const existing = state.players.find(
      (candidate) =>
        candidate.userId !== player.userId &&
        !candidate.hasLeft &&
        candidate.team === player.team &&
        candidate.isSpymaster,
    );
    if (existing) {
      throw new CodenamesError(
        "That team already has a spymaster",
        "CONFLICT",
      );
    }
    player.isSpymaster = true;
  } else {
    player.isSpymaster = false;
  }
  resetReady(state.players);
  return bumpVersions(state);
}

function randomizeRoomTeams(
  state: FullRoomState,
  actor: { userId: string },
  random: () => number,
): FullRoomState {
  requireRoomPlayer(state, actor);
  requireWaiting(state);
  const activePlayers = state.players.filter((player) => !player.hasLeft);
  const assignments = randomizeTeams(activePlayers, random);
  const byUserId = new Map(
    assignments.map((assignment) => [assignment.userId, assignment]),
  );
  for (const player of activePlayers) {
    const assignment = byUserId.get(player.userId);
    if (assignment) {
      player.team = assignment.team;
      player.isSpymaster = assignment.isSpymaster;
    }
  }
  resetReady(state.players);
  return bumpVersions(state);
}

function drawRoomWords(state: FullRoomState, actor: { userId: string }, random: () => number): FullRoomState {
  requireSpymaster(state, actor);
  requireWaiting(state);
  const game = requireGame(state);
  const words = drawWords(random);
  for (const card of game.cards) {
    if (card.position < 0 || card.position >= BOARD_SIZE) {
      throw new CodenamesError("Invalid card position", "BAD_REQUEST");
    }
    card.word = words[card.position] ?? null;
  }
  resetReady(state.players);
  return bumpVersions(state);
}

function drawRoomMap(state: FullRoomState, actor: { userId: string }, random: () => number): FullRoomState {
  requireSpymaster(state, actor);
  requireWaiting(state);
  const game = requireGame(state);
  const { startingTeam, colors } = drawMap(random);
  game.startingTeam = startingTeam;
  for (const card of game.cards) {
    if (card.position < 0 || card.position >= BOARD_SIZE) {
      throw new CodenamesError("Invalid card position", "BAD_REQUEST");
    }
    card.color = colors[card.position] ?? null;
  }
  resetReady(state.players);
  return bumpVersions(state);
}

function redrawRoomWord(
  state: FullRoomState,
  actor: { userId: string },
  position: number,
  random: () => number,
): FullRoomState {
  requireSpymaster(state, actor);
  requireWaiting(state);
  const game = requireGame(state);
  const card = findCard(game, position);
  if (card.revealed) {
    throw new CodenamesError("Cannot redraw a revealed word", "BAD_REQUEST");
  }
  const words: Array<string | null> = Array.from(
    { length: BOARD_SIZE },
    () => null,
  );
  for (const current of game.cards) {
    if (
      current.position >= 0 &&
      current.position < BOARD_SIZE
    ) {
      words[current.position] = current.word;
    }
  }
  const updated = redrawWord(words, position, random);
  card.word = updated[position];
  resetReady(state.players);
  return bumpVersions(state);
}

function setReady(
  state: FullRoomState,
  actor: { userId: string },
  ready: boolean,
): FullRoomState {
  const player = requireSpymaster(state, actor);
  requireWaiting(state);

  if (!ready) {
    player.isReady = false;
    return bumpVersions(state);
  }

  const game = requireGame(state);
  if (!isValidRoster(state) || !isValidBoard(game)) {
    throw new CodenamesError(
      "Cannot start with this roster and board",
      "CONFLICT",
    );
  }
  player.isReady = true;

  const activePlayers = state.players.filter((candidate) => !candidate.hasLeft);
  const bothSpymastersReady = (["red", "blue"] as const).every((team) =>
    activePlayers.some(
      (candidate) =>
        candidate.team === team &&
        candidate.isSpymaster &&
        candidate.isReady,
    ),
  );

  if (bothSpymastersReady) {
    const now = nowIso();
    state.room.status = "playing";
    game.status = "playing";
    game.activeTeam = game.startingTeam;
    game.startedAt = now;
    game.finishedAt = null;
    game.winnerTeam = null;
    resetTurnState(game);
    for (const card of game.cards) {
      card.revealed = false;
    }
  }

  return bumpVersions(state);
}

function submitClue(
  state: FullRoomState,
  actor: { userId: string },
  action: Extract<CodenamesAction, { type: "submit_clue" }>,
): FullRoomState {
  const game = requirePlaying(state);
  requireActiveSpymaster(state, actor, game);
  if (game.clueWord !== null || game.clueNumber !== null) {
    throw new CodenamesError("A clue has already been submitted", "CONFLICT");
  }
  const unrevealedWords = game.cards
    .filter(
      (card) =>
        !card.revealed &&
        typeof card.word === "string" &&
        card.word.trim() !== "",
    )
    .map((card) => card.word as string);
  if (!isValidClue(action.word, action.number, unrevealedWords)) {
    throw new CodenamesError("Invalid clue", "BAD_REQUEST");
  }
  game.clueWord = action.word.trim();
  game.clueNumber = action.number;
  game.guessesUsed = 0;
  game.selectedPosition = null;
  game.agreements = [];
  return bumpVersions(state);
}

function selectCard(
  state: FullRoomState,
  actor: { userId: string },
  position: number,
): FullRoomState {
  const game = requirePlaying(state);
  requireActiveGuesser(state, actor, game);
  if (game.clueWord === null || game.clueNumber === null) {
    throw new CodenamesError("No clue has been submitted", "CONFLICT");
  }
  const card = findCard(game, position);
  if (card.revealed) {
    throw new CodenamesError("Card is already revealed", "CONFLICT");
  }
  game.selectedPosition = position;
  game.agreements = [];
  return bumpVersions(state);
}

function agree(
  state: FullRoomState,
  actor: { userId: string },
): FullRoomState {
  const game = requirePlaying(state);
  const player = requireActiveGuesser(state, actor, game);
  if (
    game.clueWord === null ||
    game.clueNumber === null ||
    game.selectedPosition === null
  ) {
    throw new CodenamesError("No card is selected", "CONFLICT");
  }
  const position = game.selectedPosition;
  game.agreements = game.agreements.filter(
    (agreement) =>
      agreement.position === position && agreement.userId !== player.userId,
  );
  game.agreements.push({ userId: player.userId, position });
  return bumpVersions(state);
}

function reveal(
  state: FullRoomState,
  actor: { userId: string },
  context: TransitionContext,
): FullRoomState {
  const game = requirePlaying(state);
  requireActiveSpymaster(state, actor, game);
  if (
    game.clueWord === null ||
    game.clueNumber === null ||
    game.selectedPosition === null
  ) {
    throw new CodenamesError("No clue or selection to reveal", "CONFLICT");
  }
  const activeTeam = game.activeTeam;
  if (activeTeam === null) {
    throw new CodenamesError("No active team", "CONFLICT");
  }
  const position = game.selectedPosition;
  const card = findCard(game, position);
  if (card.revealed) {
    throw new CodenamesError("Card is already revealed", "CONFLICT");
  }
  if (card.color === null) {
    throw new CodenamesError("Card has no color", "CONFLICT");
  }

  const connectedGuessers = state.players.filter(
    (player) =>
      !player.hasLeft &&
      player.team === activeTeam &&
      !player.isSpymaster &&
      context.onlineUserIds.has(player.userId),
  );
  if (connectedGuessers.length === 0) {
    throw new CodenamesError("No connected guessers to confirm", "CONFLICT");
  }
  const allAgreed = connectedGuessers.every((player) =>
    game.agreements.some(
      (agreement) =>
        agreement.userId === player.userId &&
        agreement.position === position,
    ),
  );
  if (!allAgreed) {
    throw new CodenamesError("Not all connected guessers agreed", "CONFLICT");
  }

  const ownAgentsRemainingBeforeReveal = game.cards.filter(
    (candidate) =>
      candidate.color === activeTeam && !candidate.revealed,
  ).length;

  const resolution = resolveReveal({
    activeTeam,
    cardColor: card.color,
    guessesUsed: game.guessesUsed,
    clueNumber: game.clueNumber,
    ownAgentsRemainingBeforeReveal,
  });

  card.revealed = true;
  game.guessesUsed = resolution.guessesUsed;
  game.selectedPosition = null;
  game.agreements = [];

  if (resolution.gameOver) {
    state.room.status = "finished";
    game.status = "finished";
    game.winnerTeam = resolution.winnerTeam;
    game.finishedAt = nowIso();
  } else if (resolution.turnEnds) {
    game.activeTeam = otherTeam(activeTeam);
    resetTurnState(game);
  }

  return bumpVersions(state);
}

function finishTurn(
  state: FullRoomState,
  actor: { userId: string },
): FullRoomState {
  const game = requirePlaying(state);
  requireActiveSpymaster(state, actor, game);
  if (game.clueWord === null || game.clueNumber === null) {
    throw new CodenamesError("Cannot finish a turn without a clue", "CONFLICT");
  }
  const activeTeam = game.activeTeam;
  if (activeTeam === null) {
    throw new CodenamesError("No active team", "CONFLICT");
  }
  game.activeTeam = otherTeam(activeTeam);
  resetTurnState(game);
  return bumpVersions(state);
}

function playAgain(
  state: FullRoomState,
  actor: { userId: string },
): FullRoomState {
  requireRoomPlayer(state, actor);
  const game = requireGame(state);
  if (state.room.status !== "finished" || game.status !== "finished") {
    throw new CodenamesError("Game is not finished", "CONFLICT");
  }

  const now = nowIso();
  const roundNumber = game.roundNumber + 1;
  const newGameId = `${state.room.id}:game:${roundNumber}`;
  const newGameVersion = game.version + 1;

  state.room.status = "waiting";
  state.room.version += 1;
  state.room.updatedAt = now;
  state.players = state.players.map((player) => ({
    ...player,
    isReady: false,
  }));
  state.game = {
    id: newGameId,
    status: "waiting",
    roundNumber,
    startingTeam: null,
    activeTeam: null,
    clueWord: null,
    clueNumber: null,
    guessesUsed: 0,
    selectedPosition: null,
    winnerTeam: null,
    version: newGameVersion,
    createdAt: now,
    startedAt: null,
    finishedAt: null,
    cards: Array.from({ length: BOARD_SIZE }, (_, position) => ({
      position,
      word: null,
      color: null,
      revealed: false,
    })),
    agreements: [],
  };
  return state;
}

export function applyRoomAction(
  state: FullRoomState,
  actor: { userId: string },
  action: CodenamesAction,
  context: TransitionContext,
): FullRoomState {
  const draft = cloneState(state);
  const random = context.random ?? Math.random;

  switch (action.type) {
    case "select_team":
      return selectTeam(draft, actor, action.team);
    case "toggle_spymaster":
      return toggleSpymaster(draft, actor, action.enabled);
    case "randomize_teams":
      return randomizeRoomTeams(draft, actor, random);
    case "draw_words":
      return drawRoomWords(draft, actor, random);
    case "draw_map":
      return drawRoomMap(draft, actor, random);
    case "redraw_word":
      return redrawRoomWord(draft, actor, action.position, random);
    case "set_ready":
      return setReady(draft, actor, action.ready);
    case "submit_clue":
      return submitClue(draft, actor, action);
    case "select_card":
      return selectCard(draft, actor, action.position);
    case "agree":
      return agree(draft, actor);
    case "reveal":
      return reveal(draft, actor, context);
    case "finish_turn":
      return finishTurn(draft, actor);
    case "play_again":
      return playAgain(draft, actor);
    default:
      throw new CodenamesError("Unknown action", "BAD_REQUEST");
  }
}
