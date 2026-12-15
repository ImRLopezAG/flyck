import { join } from "node:path";
import { rolldown } from "rolldown";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { rawFixture } from "../test/fixtures/turso";
import { databaseFromClient } from "./database";
import { DEVTOOLS_DATABASES, devtoolsDatabases, type DevtoolsDatabaseHandle } from "./devtools";

afterEach(() => {
  vi.unstubAllGlobals();
  delete (globalThis as Record<symbol, unknown>)[DEVTOOLS_DATABASES];
});

const handles = () => [...(devtoolsDatabases()?.handles.values() ?? [])];

async function seeded() {
  vi.stubGlobal("__DEV__", true);
  const db = databaseFromClient(rawFixture(), "/private/var/app/Documents/app.db");
  await db.exec(`CREATE TABLE "odd ""name""" (id INTEGER PRIMARY KEY, "x y" TEXT)`);
  await db.exec("CREATE VIEW titles AS SELECT title FROM notes");
  for (let id = 1; id <= 5; id++) await db.run("INSERT INTO notes VALUES (?, ?)", id, `note ${id}`);
  const [handle] = handles() as [DevtoolsDatabaseHandle];
  return { db, handle };
}

it("registers an open database in development and unregisters it on close", async () => {
  const listener = vi.fn();
  devtoolsDatabases()!.listeners.add(listener);
  const { db, handle } = await seeded();
  expect(handle.name).toBe("app.db");
  expect(listener).toHaveBeenCalledTimes(1);
  db.close();
  expect(handles()).toEqual([]);
  expect(handle.closed).toBe(true);
  expect(listener).toHaveBeenCalledTimes(2);
  await expect(handle.tables()).rejects.toThrow("closed");
});

it("does not register in release or without __DEV__", () => {
  databaseFromClient(rawFixture());
  vi.stubGlobal("__DEV__", false);
  databaseFromClient(rawFixture());
  expect(handles()).toEqual([]);
});

it("gives a reopened database a new id", async () => {
  const first = await seeded();
  first.db.close();
  const second = await seeded();
  expect(second.handle.id).not.toBe(first.handle.id);
});

it("lists tables and views, reads bounded pages in rowid order, and keeps unusual names intact", async () => {
  const { handle } = await seeded();
  expect(await handle.tables()).toEqual([
    { name: "notes", kind: "table" },
    { name: 'odd "name"', kind: "table" },
    { name: "titles", kind: "view" },
  ]);
  expect(await handle.columns('odd "name"')).toEqual(["id", "x y"]);
  expect(await handle.rows("notes", ["title", "id"], 2, 1)).toEqual([
    ["note 2", 2],
    ["note 3", 3],
  ]);
  expect(await handle.rows("titles", ["title"], 1, 0)).toEqual([["note 1"]]);
});

it("bounds values in SQLite before they cross the native bridge", async () => {
  const { db, handle } = await seeded();
  await db.exec(
    "CREATE TABLE files AS SELECT zeroblob(1000000) AS payload, printf('%010000d', 42) AS title, 'private' AS pass",
  );
  expect(await handle.rows("files", ["payload", "title", null], 1, 0)).toEqual([
    [{ blob: 1000000 }, "0".repeat(161), null],
  ]);
  db.close();
});

it("refuses SQL in names, unknown columns, internal tables and unbounded reads", async () => {
  const { db, handle } = await seeded();
  await expect(handle.columns("notes; DROP TABLE notes")).rejects.toThrow("No table");
  await expect(handle.rows("notes", ["id FROM notes; --"], 1, 0)).rejects.toThrow("No column");
  await expect(handle.columns("sqlite_schema")).rejects.toThrow("No table");
  await expect(handle.rows("notes", ["id"], 1000, 0)).rejects.toThrow(RangeError);
  await expect(handle.rows("notes", ["id"], 1, -1)).rejects.toThrow(RangeError);
  await expect(handle.rows("notes", ["id"], 1, 1e9)).rejects.toThrow(RangeError);
  await expect(handle.rows("notes", [], 1, 0)).rejects.toThrow(RangeError);
  expect(await db.query("SELECT count(*) AS n FROM notes")).toEqual([{ n: 5 }]);
});

it("waits for an app transaction instead of reading it half done", async () => {
  const { db, handle } = await seeded();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const transaction = db.transaction(async (tx) => {
    await tx.run("DELETE FROM notes");
    await gate;
    throw new Error("rolled back");
  });
  const read = handle.rows("notes", ["id"], 10, 0);
  release();
  await expect(transaction).rejects.toThrow("rolled back");
  expect(await read).toHaveLength(5);
});

it("drops the registry from a release bundle", async () => {
  const bundle = async (dev: boolean) => {
    const build = await rolldown({
      input: join(import.meta.dirname, "database.ts"),
      platform: "neutral",
      external: (id) => !id.startsWith(".") && !id.startsWith("/"),
      transform: { define: { __DEV__: String(dev) } },
      logLevel: "silent",
    });
    const { output } = await build.generate({ format: "esm" });
    await build.close();
    return output.map((chunk) => (chunk.type === "chunk" ? chunk.code : "")).join("\n");
  };
  expect(await bundle(true)).toContain("flyck.db.devtools");
  const release = await bundle(false);
  for (const marker of ["flyck.db.devtools", "registerDevtoolsDatabase", "sqlite_schema", "table_info"])
    expect(release).not.toContain(marker);
});
