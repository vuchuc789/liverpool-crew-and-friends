import {
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export { account, session, user, verification } from "./auth-schema";
export {
  billSplitEntries,
  billSplitEntryParticipants,
  billSplitParticipants,
  billSplits,
} from "./bill-splitter-schema";
export {
  codenamesAgreements,
  codenamesCards,
  codenamesClues,
  codenamesGames,
  codenamesRoomMembers,
  codenamesRooms,
} from "./codenames-schema";

export const media = pgTable(
  "media",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    blobUrl: text("blob_url").notNull(),
    pathname: text("pathname").notNull().unique(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    width: integer("width"),
    height: integer("height"),
    caption: text("caption"),
    location: text("location"),
    event: text("event"),
    posterUrl: text("poster_url"),
    posterPathname: text("poster_pathname"),
    durationSeconds: integer("duration_seconds"),
    takenAt: date("taken_at", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    ownerId: text("owner_id").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [index("media_owner_id_idx").on(table.ownerId)],
);

export type MediaRow = typeof media.$inferSelect;
