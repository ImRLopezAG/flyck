import { DatabaseSync } from "node:sqlite";
import { databaseFromClient, type DatabaseClient } from "./database";
import { expect, it } from "vite-plus/test";
import { runMigrations } from "./migrations";

function local() {
  const sqlite = new DatabaseSync(":memory:");
  return databaseFromClient({
    exec: async (sql: string) => {
      sqlite.exec(sql);
    },
    all: async (sql: string, ...args: any[]) => sqlite.prepare(sql).all(...args),
    run: async (sql: string, ...args: any[]) => sqlite.prepare(sql).run(...args),
  } as unknown as DatabaseClient);
}

it("applies bundled migrations once before a loader reads the new column", async () => {
  const db = local();
  const migrations = [
    { name: "0000_notes", hash: "first", sql: ["CREATE TABLE notes (id INTEGER PRIMARY KEY)"] },
    { name: "0001_title", hash: "second", sql: ["ALTER TABLE notes ADD COLUMN title TEXT"] },
  ];
  await runMigrations(db, migrations);
  await runMigrations(db, migrations);
  await db.run("INSERT INTO notes VALUES (?, ?)", 1, "ready");
  expect(await db.query("SELECT title FROM notes")).toEqual([{ title: "ready" }]);
});

it("rolls back a failed migration and reports its name", async () => {
  const db = local();
  await expect(
    runMigrations(db, [{ name: "0002_broken", hash: "broken", sql: ["CREATE TABLE transient (id)", "INVALID SQL"] }]),
  ).rejects.toThrow("0002_broken");
  expect(await db.query("SELECT name FROM sqlite_master WHERE name = 'transient'")).toEqual([]);
});

it("rolls back the entire pending batch and preserves existing rows and journal", async () => {
  const db = local();
  const first = { name: "first", hash: "one", sql: ["CREATE TABLE saved (id)", "INSERT INTO saved VALUES (7)"] };
  const next = { name: "next", hash: "two", sql: ["DELETE FROM saved", "CREATE TABLE transient (id)"] };
  await runMigrations(db, [first]);
  await expect(
    runMigrations(db, [first, next, { name: "broken", hash: "three", sql: ["INVALID SQL"] }]),
  ).rejects.toThrow("broken");
  expect(await db.query("SELECT name FROM __flyck_migrations")).toEqual([{ name: "first" }]);
  expect(await db.query("SELECT * FROM saved")).toEqual([{ id: 7 }]);
  expect(await db.query("SELECT name FROM sqlite_master WHERE name = 'transient'")).toEqual([]);
  await expect(runMigrations(db, [])).rejects.toThrow("downgrade");
  await expect(runMigrations(db, [next, first])).rejects.toThrow("prefix");
  await expect(runMigrations(db, [{ ...first, hash: "changed" }])).rejects.toThrow("changed");
  await expect(runMigrations(db, [first, first])).rejects.toThrow("Duplicate");
  await runMigrations(db, [first, next]);
});
