import { createCollection, createLiveQueryCollection } from "@tanstack/db";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import { expect, it, vi } from "vite-plus/test";
import { sdkFixture } from "../../test/fixtures/turso";
import { drizzle } from "./drizzle";
import { tursoCollectionOptions, mmkvCollectionOptions } from "./collections";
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
