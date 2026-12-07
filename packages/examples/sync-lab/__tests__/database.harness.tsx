import "@flyck/db/register";
import { describe, expect, it } from "nitro-ui-harness";
import { turso } from "@flyck/db";

describe("offline database", () => {
  it("creates, writes, queries and reopens a local database without fetch", async () => {
    const scope = globalThis as unknown as { fetch?: unknown };
    const previous = scope.fetch;
    let requests = 0;
    scope.fetch = () => {
      requests++;
      throw new Error("Local database attempted HTTP");
    };
    try {
      const path = `offline-${Date.now()}.db`;
      const db = await turso({ path });
      await db.exec("CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT)");
      await db.run("INSERT INTO notes VALUES (?, ?)", 1, "offline");
      expect(await db.query("SELECT title FROM notes WHERE id = ?", [1]).then((rows) => rows[0])).toEqual({
        title: "offline",
      });
      db.close();
      const reopened = await turso({ path });
      expect(await reopened.query("SELECT title FROM notes").then((rows) => rows[0])).toEqual({ title: "offline" });
      reopened.close();
      expect(requests).toBe(0);
    } finally {
      scope.fetch = previous;
    }
  });
});

describe("Drizzle and bundled migrations", () => {
  it("migrates a local database and runs a Drizzle insert and select", async () => {
    const { drizzle, runMigrations } = await import("@flyck/db");
    const { sqliteTable, integer, text } = await import("drizzle-orm/sqlite-core");
    const db = await turso({ path: `migrations-${Date.now()}.db` });
    try {
      await runMigrations(db, [
        { name: "create", hash: "create", sql: ["CREATE TABLE notes (id INTEGER PRIMARY KEY)"] },
        { name: "title", hash: "title", sql: ["ALTER TABLE notes ADD title TEXT NOT NULL DEFAULT ''"] },
      ]);
      const notes = sqliteTable("notes", { id: integer().primaryKey(), title: text().notNull() });
      const orm = drizzle(db);
      await orm.insert(notes).values({ id: 1, title: "migrated" });
      expect(await orm.select().from(notes)).toEqual([{ id: 1, title: "migrated" }]);
      await orm.transaction(async (tx) => {
        await tx.update(notes).set({ title: "transaction" });
      });
      expect(await orm.select().from(notes)).toEqual([{ id: 1, title: "transaction" }]);
    } finally {
      db.close();
    }
  });
});

describe("TanStack database collections", () => {
  it("persists an official SQLite collection across a database reopen", async () => {
    const { createCollection } = await import("@tanstack/db");
    const { createTursoPersistence, persistedCollectionOptions } = await import("@flyck/db");
    const path = `persisted-${Date.now()}.db`;
    const open = async () => {
      const database = await turso({ path });
      const collection = createCollection(
        persistedCollectionOptions<{ id: number; title: string }, number>({
          id: "notes",
          getKey: (row) => row.id,
          persistence: createTursoPersistence({ database }),
        }),
      );
      await collection.preload();
      return { database, collection };
    };
    const first = await open();
    await first.collection.insert({ id: 1, title: "saved" }).when("settled");
    await first.collection.cleanup();
    first.database.close();
    const second = await open();
    expect(second.collection.get(1)?.title).toBe("saved");
    await second.collection.cleanup();
    second.database.close();
  });
  it("refreshes a Drizzle collection and live query after a local mutation", async () => {
    const { createCollection, createLiveQueryCollection } = await import("@tanstack/db");
    const { drizzle, tursoCollectionOptions } = await import("@flyck/db");
    const { sqliteTable, integer, text } = await import("drizzle-orm/sqlite-core");
    const database = await turso({ path: `collection-${Date.now()}.db` });
    await database.exec("CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL)");
    const table = sqliteTable("notes", { id: integer().primaryKey(), title: text().notNull() });
    const collection = createCollection(
      tursoCollectionOptions({ db: drizzle(database), table, getKey: (row) => row.id }),
    );
    const live = createLiveQueryCollection((q) =>
      q.from({ note: collection }).select(({ note }) => ({ id: note.id, title: note.title })),
    );
    await live.preload();
    await collection.insert({ id: 1, title: "local" }).when("settled");
    expect(live.get(1)?.title).toBe("local");
    await live.cleanup();
    await collection.cleanup();
    database.close();
  });
});

describe("MMKV collections", () => {
  it("recreates a settings collection from native storage", async () => {
    const { createCollection } = await import("@tanstack/db");
    const { mmkvCollectionOptions } = await import("@flyck/db");
    const options = {
      id: `settings-${Date.now()}`,
      schema: {
        "~standard": {
          version: 1 as const,
          vendor: "sync-lab",
          validate: (input: unknown) => ({ value: input as { id: string; theme: string } }),
        },
      },
    };
    const first = createCollection(mmkvCollectionOptions(options));
    await first.preload();
    await first.insert({ id: "theme", theme: "dark" }).when("settled");
    await first.cleanup();
    const second = createCollection(mmkvCollectionOptions(options));
    await second.preload();
    expect(second.get("theme")?.theme).toBe("dark");
    await second.cleanup();
  });
});
