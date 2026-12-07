import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { expect, it } from "vite-plus/test";
import { drizzle } from "./drizzle";
import { sdkFixture } from "../test/fixtures/turso";

const notes = sqliteTable("notes", { id: integer().primaryKey(), title: text().notNull() });

it("runs the SQLite proxy Drizzle session with positional rows and rollback", async () => {
  const db = drizzle(sdkFixture());
  await db.insert(notes).values({ id: 1, title: "local" });
  expect(await db.select().from(notes)).toEqual([{ id: 1, title: "local" }]);
  await expect(
    db.transaction(async (tx) => {
      await tx.insert(notes).values({ id: 2, title: "rollback" });
      throw new Error("abort");
    }),
  ).rejects.toThrow("abort");
  expect(await db.select().from(notes)).toEqual([{ id: 1, title: "local" }]);
});

it("rolls back nested Drizzle work while retaining outer writes", async () => {
  const db = drizzle(sdkFixture());
  await db.transaction(async (tx) => {
    await tx.insert(notes).values({ id: 1, title: "outer" });
    await expect(
      tx.transaction(async (nested) => {
        await nested.insert(notes).values({ id: 2, title: "nested" });
        throw new Error("abort");
      }),
    ).rejects.toThrow("abort");
  });
  expect(await db.select().from(notes)).toEqual([{ id: 1, title: "outer" }]);
});
