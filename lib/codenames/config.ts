export const MIN_PLAYERS = 4;
export const BOARD_SIZE = 25;
export const STARTING_AGENTS = 9;
export const OTHER_AGENTS = 8;
export const NEUTRAL_AGENTS = 7;
export const BLACK_AGENTS = 1;

const DEFAULT_MAX_ROOMS = 2;
const DEFAULT_MAX_PLAYERS = 10;

export type CodenamesConfig = {
  maxRooms: number;
  maxPlayers: number;
};

function parsePositiveInt(raw: string | undefined): number | null {
  if (raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const value = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(value) || value <= 0) {
    return null;
  }
  return value;
}

export function getCodenamesConfig(): CodenamesConfig {
  const maxRooms = parsePositiveInt(process.env.CODENAMES_MAX_ROOMS);
  const maxPlayers = parsePositiveInt(process.env.CODENAMES_MAX_PLAYERS);

  return {
    maxRooms: maxRooms ?? DEFAULT_MAX_ROOMS,
    maxPlayers: Math.max(MIN_PLAYERS, maxPlayers ?? DEFAULT_MAX_PLAYERS),
  };
}
