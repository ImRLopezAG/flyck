import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vite-plus/test";
import { TursoSQLiteDriver, createTursoPersistence } from "./persistence";
import type { TursoDatabase } from "./turso";

function local() {
  const sqlite = new DatabaseSync(":memory:");
  return {
    exec: async (sql: string) => {
      sqlite.exec(sql);
    },
    all: async (sql: string, ...params: any[]) => sqlite.prepare(sql).all(...params),
    run: async (sql: string, ...params: any[]) => sqlite.prepare(sql).run(...params),
  } as unknown as TursoDatabase;
}

it("rolls back nested work and serializes drivers sharing one database", async () => {
  const db = local();
  const driver = new TursoSQLiteDriver(db);
  const second = new TursoSQLiteDriver(db);
  await driver.exec("CREATE TABLE notes (id INTEGER PRIMARY KEY)");
  await driver.transaction(async (tx) => {
    await tx.run("INSERT INTO notes VALUES (?)", [1]);
    await expect(
      tx.transaction(async (nested) => {
        await nested.run("INSERT INTO notes VALUES (?)", [2]);
        throw new Error("abort");
      }),
    ).rejects.toThrow("abort");
  });
  await Promise.all([
    driver.transaction(async (tx) => {
      await tx.run("INSERT INTO notes VALUES (3)");
    }),
    second.run("INSERT INTO notes VALUES (4)"),
  ]);
  expect(await driver.query("SELECT id FROM notes ORDER BY id")).toEqual([{ id: 1 }, { id: 3 }, { id: 4 }]);
});

it("uses conservative local schema mismatch handling and caches collection adapters", () => {
  const persistence = createTursoPersistence({ database: local() });
  const resolve = persistence.resolvePersistenceForCollection!;
  expect(resolve({ collectionId: "test", mode: "sync-absent", schemaVersion: 1 }).adapter).toBe(
    resolve({ collectionId: "test", mode: "sync-absent", schemaVersion: 1 }).adapter,
  );
  expect(resolve({ collectionId: "test", mode: "sync-present", schemaVersion: 1 }).adapter).not.toBe(
    resolve({ collectionId: "test", mode: "sync-absent", schemaVersion: 1 }).adapter,
  );
});

it("round trips a collection through TanStack's official persistence core", async () => {
  const { createCollection } = await import("@tanstack/db");
  const { persistedCollectionOptions } = await import("@tanstack/db-sqlite-persistence-core");
  const database = local();
  const options = () =>
    persistedCollectionOptions<{ id: number; title: string }, number>({
      id: "persisted-notes",
      getKey: (row) => row.id,
      persistence: createTursoPersistence({ database }),
    });
  const first = createCollection(options());
  await first.preload();
  await first.insert({ id: 1, title: "saved" }).when("settled");
  await first.cleanup();
  const second = createCollection(options());
  await second.preload();
  expect(second.get(1)).toMatchObject({ id: 1, title: "saved" });
  await second.cleanup();
});
