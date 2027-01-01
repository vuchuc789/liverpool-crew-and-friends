import {
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export const billSplits = pgTable(
  "bill_splits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("bill_splits_owner_id_idx").on(table.ownerId)],
);

export const billSplitParticipants = pgTable(
  "bill_split_participants",
  {
    splitId: uuid("split_id")
      .notNull()
      .references(() => billSplits.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.splitId, table.userId] }),
    index("bill_split_participants_user_id_idx").on(table.userId),
  ],
);

export const billSplitEntries = pgTable(
  "bill_split_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    splitId: uuid("split_id")
      .notNull()
      .references(() => billSplits.id, { onDelete: "cascade" }),
    paidById: text("paid_by_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdById: text("created_by_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    amountPence: integer("amount_pence").notNull(),
    note: text("note").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("bill_split_entries_split_id_idx").on(table.splitId),
    index("bill_split_entries_paid_by_id_idx").on(table.paidById),
    index("bill_split_entries_created_by_id_idx").on(table.createdById),
  ],
);

export const billSplitEntryParticipants = pgTable(
  "bill_split_entry_participants",
  {
    entryId: uuid("entry_id")
      .notNull()
      .references(() => billSplitEntries.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
  },
  (table) => [
    primaryKey({ columns: [table.entryId, table.userId] }),
    index("bill_split_entry_participants_user_id_idx").on(table.userId),
  ],
);
