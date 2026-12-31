import {
  date,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const media = pgTable("media", {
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
});

export type MediaRow = typeof media.$inferSelect;
