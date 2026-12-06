import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * The notes table. `dirty` marks a row with a local change the sync server has not seen; the
 * drizzle/ migration creates the same table.
 */
export const notes = sqliteTable(
  "notes",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull().default(""),
    body: text("body").notNull().default(""),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    /** Set when the note is deleted. The row stays, so Undo and sync both have something to act on. */
    deletedAt: integer("deleted_at"),
    dirty: integer("dirty").notNull().default(0),
  },
  (table) => [index("notes_updated_at_idx").on(table.updatedAt)],
);

export type Note = typeof notes.$inferSelect;
