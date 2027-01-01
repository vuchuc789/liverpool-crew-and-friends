import { z } from "zod";

export type Team = "red" | "blue";
export type CardColor = Team | "neutral" | "black";
export type RoomStatus = "waiting" | "playing" | "finished";

export type CodenamesAction =
  | { type: "select_team"; team: Team }
  | { type: "toggle_spymaster"; enabled: boolean }
  | { type: "randomize_teams" }
  | { type: "draw_words" }
  | { type: "draw_map" }
  | { type: "redraw_word"; position: number }
  | { type: "set_ready"; ready: boolean }
  | { type: "submit_clue"; word: string; number: number }
  | { type: "select_card"; position: number }
  | { type: "agree" }
  | { type: "reveal" }
  | { type: "finish_turn" }
  | { type: "play_again" };

const teamSchema = z.enum(["red", "blue"]);

export const codenamesActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("select_team"), team: teamSchema }),
  z.object({ type: z.literal("toggle_spymaster"), enabled: z.boolean() }),
  z.object({ type: z.literal("randomize_teams") }),
  z.object({ type: z.literal("draw_words") }),
  z.object({ type: z.literal("draw_map") }),
  z.object({ type: z.literal("redraw_word"), position: z.number().int() }),
  z.object({ type: z.literal("set_ready"), ready: z.boolean() }),
  z.object({
    type: z.literal("submit_clue"),
    word: z.string(),
    number: z.number().int(),
  }),
  z.object({ type: z.literal("select_card"), position: z.number().int() }),
  z.object({ type: z.literal("agree") }),
  z.object({ type: z.literal("reveal") }),
  z.object({ type: z.literal("finish_turn") }),
  z.object({ type: z.literal("play_again") }),
]);

export type FullRoomState = {
  room: {
    id: string;
    status: RoomStatus;
    version: number;
    createdAt: string;
    updatedAt: string;
  };
  players: Array<{
    userId: string;
    name: string;
    nickname: string | null;
    team: Team | null;
    isSpymaster: boolean;
    isReady: boolean;
    joinedAt: string;
    hasLeft: boolean;
  }>;
  game: {
    id: string;
    status: RoomStatus;
    roundNumber: number;
    startingTeam: Team | null;
    activeTeam: Team | null;
    clueWord: string | null;
    clueNumber: number | null;
    guessesUsed: number;
    selectedPosition: number | null;
    winnerTeam: Team | null;
    version: number;
    createdAt: string;
    startedAt: string | null;
    finishedAt: string | null;
    cards: Array<{
      position: number;
      word: string | null;
      color: CardColor | null;
      revealed: boolean;
    }>;
    agreements: Array<{ userId: string; position: number }>;
  } | null;
};

export type RoomSummary = {
  id: string;
  status: RoomStatus;
  playerCount: number;
  maxPlayers: number;
  createdAt: string;
};

export type Viewer = {
  userId: string;
  isMember: boolean;
  team: Team | null;
  isSpymaster: boolean;
};

export type ProjectedCard = {
  position: number;
  word: string | null;
  color: CardColor | null;
  revealed: boolean;
};

export type RoomSnapshot = {
  roomId: string;
  status: RoomStatus;
  version: number;
  players: Array<{
    userId: string;
    displayName: string;
    team: Team | null;
    isSpymaster: boolean;
    isReady: boolean;
    isSelf: boolean;
    online: boolean;
    hasLeft: boolean;
  }>;
  you: {
    userId: string;
    team: Team | null;
    isSpymaster: boolean;
    isReady: boolean;
    agreed: boolean;
  };
  onlineUserIds: string[];
  game: {
    id: string;
    status: RoomStatus;
    roundNumber: number;
    startingTeam: Team | null;
    activeTeam: Team | null;
    clueWord: string | null;
    clueNumber: number | null;
    guessesUsed: number;
    selectedPosition: number | null;
    winnerTeam: Team | null;
    map: CardColor[] | null;
    cards: ProjectedCard[];
    agreedUserIds: string[];
    canReveal: boolean;
  } | null;
};

export type CodenamesErrorCode =
  | "BAD_REQUEST"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT";

export class CodenamesError extends Error {
  readonly code: CodenamesErrorCode;

  constructor(message: string, code: CodenamesErrorCode = "BAD_REQUEST") {
    super(message);
    this.name = "CodenamesError";
    this.code = code;
  }
}
