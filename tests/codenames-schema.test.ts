import { getTableColumns, getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  codenamesAgreements,
  codenamesCards,
  codenamesClues,
  codenamesGames,
  codenamesRoomMembers,
  codenamesRooms,
} from "@/db/schema";

describe("Codenames schema", () => {
  it("defines the rooms table", () => {
    expect(getTableName(codenamesRooms)).toBe("codenames_rooms");
    const columns = getTableColumns(codenamesRooms);
    expect(Object.keys(columns).sort()).toEqual([
      "createdAt",
      "id",
      "status",
      "updatedAt",
      "version",
    ]);
  });

  it("defines the room members table", () => {
    expect(getTableName(codenamesRoomMembers)).toBe("codenames_room_members");
    const columns = getTableColumns(codenamesRoomMembers);
    expect(Object.keys(columns).sort()).toEqual([
      "isReady",
      "isSpymaster",
      "joinedAt",
      "leftAt",
      "roomId",
      "team",
      "userId",
    ]);
    expect(columns.isReady.notNull).toBe(true);
    expect(columns.isReady.default).toBe(false);
  });

  it("defines the games table", () => {
    expect(getTableName(codenamesGames)).toBe("codenames_games");
    const columns = getTableColumns(codenamesGames);
    expect(Object.keys(columns).sort()).toEqual([
      "activeTeam",
      "clueNumber",
      "clueWord",
      "createdAt",
      "finishedAt",
      "guessesUsed",
      "id",
      "roomId",
      "roundNumber",
      "selectedPosition",
      "startedAt",
      "startingTeam",
      "status",
      "version",
      "winnerTeam",
    ]);
  });

  it("defines the cards table with nullable word and color", () => {
    expect(getTableName(codenamesCards)).toBe("codenames_cards");
    const columns = getTableColumns(codenamesCards);
    expect(Object.keys(columns).sort()).toEqual([
      "color",
      "gameId",
      "position",
      "revealed",
      "word",
    ]);
    expect(columns.word.notNull).toBe(false);
    expect(columns.color.notNull).toBe(false);
    expect(columns.revealed.notNull).toBe(true);
    expect(columns.revealed.default).toBe(false);
  });

  it("defines the agreements table", () => {
    expect(getTableName(codenamesAgreements)).toBe("codenames_agreements");
    const columns = getTableColumns(codenamesAgreements);
    expect(Object.keys(columns).sort()).toEqual([
      "createdAt",
      "gameId",
      "position",
      "userId",
    ]);
  });

  it("defines the clues table", () => {
    expect(getTableName(codenamesClues)).toBe("codenames_clues");
    const columns = getTableColumns(codenamesClues);
    expect(Object.keys(columns).sort()).toEqual([
      "createdAt",
      "gameId",
      "id",
      "number",
      "team",
      "word",
    ]);
  });
});
