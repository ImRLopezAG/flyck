import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { databaseFromClient, type DatabaseClient } from "./database";
import { expect, it } from "vite-plus/test";
import { runMigrations } from "./migrations";

function local(sqlite = new DatabaseSync(":memory:")) {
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

it("recovers after the journal write fails and applies a non-idempotent batch once across reopens", async () => {
  const root = mkdtempSync(join(tmpdir(), "flyck-migrations-"));
  const path = join(root, "notes.sqlite");
  const first = { name: "initial", hash: "a", sql: ["CREATE TABLE notes (id)", "INSERT INTO notes VALUES (1)"] };
  const batch = [
    first,
    { name: "seed", hash: "b", sql: ["INSERT INTO notes VALUES (2)"] },
    { name: "title", hash: "c", sql: ["ALTER TABLE notes ADD COLUMN title TEXT"] },
  ];
  async function open(run: (db: ReturnType<typeof local>) => Promise<void>) {
    const sqlite = new DatabaseSync(path);
    try {
      await run(local(sqlite));
    } finally {
      sqlite.close();
    }
  }
  try {
    await open(async (db) => {
      await runMigrations(db, [first]);
      await db.exec(`CREATE TEMP TRIGGER reject_title BEFORE INSERT ON __flyck_migrations
        WHEN NEW.name = 'title' BEGIN SELECT RAISE(ABORT, 'journal unavailable'); END`);
      await expect(runMigrations(db, batch)).rejects.toThrow("Migration title failed");
    });
    await open(async (db) => {
      expect(await db.query("SELECT * FROM notes")).toEqual([{ id: 1 }]);
      expect(await db.query("SELECT * FROM __flyck_migrations")).toEqual([{ name: "initial", hash: "a" }]);
      await runMigrations(db, batch);
    });
    await open(async (db) => {
      await runMigrations(db, batch);
      expect(await db.query("SELECT id, title FROM notes ORDER BY id")).toEqual([
        { id: 1, title: null },
        { id: 2, title: null },
      ]);
      expect(await db.query("SELECT * FROM __flyck_migrations ORDER BY rowid")).toEqual(
        batch.map(({ name, hash }) => ({ name, hash })),
      );
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
