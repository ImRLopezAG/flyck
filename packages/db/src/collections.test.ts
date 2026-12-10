import { createCollection, createLiveQueryCollection } from "@tanstack/db";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import { expect, it, vi } from "vite-plus/test";
import { sdkFixture } from "../test/fixtures/turso";
import { drizzle } from "./drizzle";
import { tursoCollectionOptions, mmkvCollectionOptions } from "./collections";
import { createSync } from "./sync";
vi.mock("nitro-core", () => {
  const stores = new Map<string, Map<string, string>>();
  return {
    NitroModules: {
      getHybridClass: () =>
        class {
          private store: Map<string, string>;
          constructor({ id }: { id: string }) {
            if (!stores.has(id)) stores.set(id, new Map());
            this.store = stores.get(id)!;
          }
          getString(key: string) {
            return this.store.get(key);
          }
          set(key: string, value: string) {
            this.store.set(key, value);
          }
          remove(key: string) {
            this.store.delete(key);
          }
        },
    },
  };
});
const notes = sqliteTable("notes", { id: integer().primaryKey(), title: text().notNull() });
it.each([true, false])(
  "refreshes policy pulls regardless of collection initialization order (%s)",
  async (policyFirst) => {
    const native = sdkFixture();
    Object.defineProperty(native, "path", { value: `order-${policyFirst}` });
    native.push = async () => {};
    const orm = drizzle(native);
    let sync: ReturnType<typeof createSync> | undefined;
    if (policyFirst) sync = createSync({ db: native });
    const collection = createCollection(tursoCollectionOptions({ db: orm, table: notes, getKey: (row) => row.id }));
    await collection.preload();
    sync ??= createSync({ db: native });
    await collection.insert({ id: 1, title: "local" }).when("settled");
    await native.run("UPDATE notes SET title = 'remote' WHERE id = 1");
    await sync.sync();
    expect(collection.get(1)?.title).toBe("remote");
    sync.dispose();
    await native.run("UPDATE notes SET title = 'after' WHERE id = 1");
    await native.pull();
    expect(collection.get(1)?.title).toBe("after");
    await collection.cleanup();
  },
);
it("publishes local mutations and refreshes after a successful pull", async () => {
  const native = sdkFixture();
  const db = drizzle(native);
  const collection = createCollection(tursoCollectionOptions({ db, table: notes, getKey: (row) => row.id }));
  await collection.preload();
  const live = createLiveQueryCollection((q) =>
    q.from({ note: collection }).select(({ note }) => ({ id: note.id, title: note.title })),
  );
  await live.preload();
  await collection.insert({ id: 1, title: "local" }).when("settled");
  expect(collection.get(1)?.title).toBe("local");
  await collection
    .update(1, (draft) => {
      draft.title = "updated";
    })
    .when("settled");
  expect((await db.select().from(notes))[0]?.title).toBe("updated");
  await native.run("UPDATE notes SET title = 'remote' WHERE id = 1");
  await native.pull();
  expect(collection.get(1)?.title).toBe("remote");
  expect(live.get(1)?.title).toBe("remote");
  await collection.delete(1).when("settled");
  expect(await db.select().from(notes)).toEqual([]);
  await live.cleanup();
  await collection.cleanup();
});
it("recreates settings from MMKV storage and defaults keys to id", async () => {
  const options = { id: "settings-test", schema: z.object({ id: z.string(), theme: z.string() }) };
  const first = createCollection(mmkvCollectionOptions(options));
  await first.preload();
  await first.insert({ id: "theme", theme: "dark" }).when("settled");
  await first.cleanup();
  const second = createCollection(mmkvCollectionOptions(options));
  await second.preload();
  expect(second.get("theme")?.theme).toBe("dark");
  await second.cleanup();
});
it("refreshes only the mutated table's collections on local writes, and all of them on pull", async () => {
  const native = sdkFixture();
  await native.exec("CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT NOT NULL)");
  await native.run("INSERT INTO tags VALUES (1, 'a')");
  const tags = sqliteTable("tags", { id: integer().primaryKey(), name: text().notNull() });
  const db = drizzle(native);
  const noteRows = createCollection(tursoCollectionOptions({ db, table: notes, getKey: (row) => row.id }));
  const tagRows = createCollection(tursoCollectionOptions({ db, table: tags, getKey: (row) => row.id }));
  await noteRows.preload();
  await tagRows.preload();
  await native.run("UPDATE tags SET name = 'b' WHERE id = 1");
  await noteRows.insert({ id: 1, title: "local" }).when("settled");
  // The notes write didn't re-read tags.
  expect(tagRows.get(1)?.name).toBe("a");
  await native.pull();
  expect(tagRows.get(1)?.name).toBe("b");
  await noteRows.cleanup();
  await tagRows.cleanup();
});
