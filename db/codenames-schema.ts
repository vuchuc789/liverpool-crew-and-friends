import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export const codenamesRooms = pgTable("codenames_rooms", {
  id: uuid("id").defaultRandom().primaryKey(),
  status: text("status").default("waiting").notNull(),
  version: integer("version").default(1).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const codenamesRoomMembers = pgTable(
  "codenames_room_members",
  {
    roomId: uuid("room_id")
      .notNull()
      .references(() => codenamesRooms.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    team: text("team"),
    isSpymaster: boolean("is_spymaster").default(false).notNull(),
    isReady: boolean("is_ready").default(false).notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    leftAt: timestamp("left_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.roomId, table.userId] }),
    index("codenames_room_members_user_id_idx").on(table.userId),
  ],
);

export const codenamesGames = pgTable(
  "codenames_games",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roomId: uuid("room_id")
      .notNull()
      .references(() => codenamesRooms.id, { onDelete: "cascade" }),
    status: text("status").default("waiting").notNull(),
    roundNumber: integer("round_number").default(1).notNull(),
    startingTeam: text("starting_team"),
    activeTeam: text("active_team"),
    clueWord: text("clue_word"),
    clueNumber: integer("clue_number"),
    guessesUsed: integer("guesses_used").default(0).notNull(),
    selectedPosition: integer("selected_position"),
    winnerTeam: text("winner_team"),
    version: integer("version").default(1).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    unique("codenames_games_room_id_round_number_unique").on(
      table.roomId,
      table.roundNumber,
    ),
    index("codenames_games_room_id_idx").on(table.roomId),
  ],
);

export const codenamesCards = pgTable(
  "codenames_cards",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => codenamesGames.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    word: text("word"),
    color: text("color"),
    revealed: boolean("revealed").default(false).notNull(),
  },
  (table) => [primaryKey({ columns: [table.gameId, table.position] })],
);

export const codenamesAgreements = pgTable(
  "codenames_agreements",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => codenamesGames.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.gameId, table.userId] })],
);

export const codenamesClues = pgTable(
  "codenames_clues",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    gameId: uuid("game_id")
      .notNull()
      .references(() => codenamesGames.id, { onDelete: "cascade" }),
    team: text("team").notNull(),
    word: text("word").notNull(),
    number: integer("number").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("codenames_clues_game_id_idx").on(table.gameId)],
);
