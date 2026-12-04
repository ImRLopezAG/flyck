import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vite-plus/test";
import { runMigrations } from "./migrations";

function local() {
  const sqlite = new DatabaseSync(":memory:");
  return {
    exec: async (sql: string) => {
      sqlite.exec(sql);
    },
    all: async (sql: string, ...args: any[]) => sqlite.prepare(sql).all(...args),
    run: async (sql: string, ...args: any[]) => sqlite.prepare(sql).run(...args),
  };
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
  expect(await db.all("SELECT title FROM notes")).toEqual([{ title: "ready" }]);
});

it("rolls back a failed migration and reports its name", async () => {
  const db = local();
  await expect(
    runMigrations(db, [{ name: "0002_broken", hash: "broken", sql: ["CREATE TABLE transient (id)", "INVALID SQL"] }]),
  ).rejects.toThrow("0002_broken");
  expect(await db.all("SELECT name FROM sqlite_master WHERE name = 'transient'")).toEqual([]);
});
