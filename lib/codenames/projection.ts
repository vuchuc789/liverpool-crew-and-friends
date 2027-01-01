import {
  CodenamesError,
  type CardColor,
  type FullRoomState,
  type ProjectedCard,
  type RoomSnapshot,
} from "@/lib/codenames/types";

type Player = FullRoomState["players"][number];
type Game = NonNullable<FullRoomState["game"]>;

export function displayName(player: {
  nickname: string | null;
  name: string;
}): string {
  return player.nickname?.trim() || player.name;
}

function connectedActiveGuesserIds(
  state: FullRoomState,
  onlineUserIds: ReadonlySet<string>,
): Set<string> {
  const activeTeam = state.game?.activeTeam ?? null;
  if (activeTeam === null) {
    return new Set();
  }
  return new Set(
    state.players
      .filter(
        (player) =>
          !player.hasLeft &&
          player.team === activeTeam &&
          !player.isSpymaster &&
          onlineUserIds.has(player.userId),
      )
      .map((player) => player.userId),
  );
}

function currentAgreementIds(
  state: FullRoomState,
  onlineUserIds: ReadonlySet<string>,
): string[] {
  const game = state.game;
  if (
    game === null ||
    state.room.status !== "playing" ||
    game.selectedPosition === null
  ) {
    return [];
  }
  const connectedGuessers = connectedActiveGuesserIds(state, onlineUserIds);
  return game.agreements
    .filter(
      (agreement) =>
        agreement.position === game.selectedPosition &&
        connectedGuessers.has(agreement.userId),
    )
    .map((agreement) => agreement.userId);
}

export function canReveal(
  state: FullRoomState,
  onlineUserIds: ReadonlySet<string>,
): boolean {
  const game = state.game;
  if (
    state.room.status !== "playing" ||
    game === null ||
    game.status !== "playing" ||
    game.activeTeam === null ||
    game.clueWord === null ||
    game.clueNumber === null ||
    game.selectedPosition === null
  ) {
    return false;
  }

  const connectedGuessers = connectedActiveGuesserIds(state, onlineUserIds);
  if (connectedGuessers.size === 0) {
    return false;
  }

  const position = game.selectedPosition;
  return [...connectedGuessers].every((userId) =>
    game.agreements.some(
      (agreement) =>
        agreement.userId === userId && agreement.position === position,
    ),
  );
}

function projectCards(
  game: Game,
  revealAllColors: boolean,
): ProjectedCard[] {
  return [...game.cards]
    .sort((a, b) => a.position - b.position)
    .map((card) => ({
      position: card.position,
      word: card.word,
      color: revealAllColors || card.revealed ? card.color : null,
      revealed: card.revealed,
    }));
}

function projectMap(
  cards: ProjectedCard[],
  revealMap: boolean,
): CardColor[] | null {
  if (!revealMap || cards.length === 0) {
    return null;
  }
  if (cards.some((card) => card.color === null)) {
    return null;
  }
  return cards.map((card) => card.color as CardColor);
}

export function buildRoomSnapshot(
  state: FullRoomState,
  viewer: { userId: string; onlineUserIds: ReadonlySet<string> },
): RoomSnapshot {
  const member = state.players.find(
    (player) => player.userId === viewer.userId && !player.hasLeft,
  );
  if (!member) {
    throw new CodenamesError("Not a room member", "FORBIDDEN");
  }

  const onlineUserIds = state.players
    .filter(
      (player) => !player.hasLeft && viewer.onlineUserIds.has(player.userId),
    )
    .map((player) => player.userId);

  const game = state.game;
  const agreedUserIds = currentAgreementIds(state, viewer.onlineUserIds);
  const viewerIsSpymaster = member.isSpymaster;
  const finished = state.room.status === "finished";
  const revealAllColors = viewerIsSpymaster || finished;
  const revealMap = revealAllColors;

  let projectedGame: RoomSnapshot["game"] = null;
  if (game !== null) {
    const cards = projectCards(game, revealAllColors);
    projectedGame = {
      id: game.id,
      status: game.status,
      roundNumber: game.roundNumber,
      startingTeam: game.startingTeam,
      activeTeam: game.activeTeam,
      clueWord: game.clueWord,
      clueNumber: game.clueNumber,
      guessesUsed: game.guessesUsed,
      selectedPosition: game.selectedPosition,
      winnerTeam: game.winnerTeam,
      map: projectMap(cards, revealMap),
      cards,
      agreedUserIds,
      canReveal: canReveal(state, viewer.onlineUserIds),
    };
  }

  return {
    roomId: state.room.id,
    status: state.room.status,
    version: state.room.version,
    players: state.players.map((player: Player) => ({
      userId: player.userId,
      displayName: displayName(player),
      team: player.team,
      isSpymaster: player.isSpymaster,
      isReady: player.isReady,
      isSelf: player.userId === viewer.userId,
      online: !player.hasLeft && viewer.onlineUserIds.has(player.userId),
      hasLeft: player.hasLeft,
    })),
    you: {
      userId: member.userId,
      team: member.team,
      isSpymaster: member.isSpymaster,
      isReady: member.isReady,
      agreed: agreedUserIds.includes(member.userId),
    },
    onlineUserIds,
    game: projectedGame,
  };
}
