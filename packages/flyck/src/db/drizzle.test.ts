import { DatabaseSync } from "node:sqlite";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { expect, it } from "vite-plus/test";
import { drizzle } from "./drizzle";
import type { TursoDatabase } from "./turso";

const notes = sqliteTable("notes", { id: integer().primaryKey(), title: text().notNull() });

/** CPU contract fixture: the shape of the pinned SDK's Statement and database. */
function sdkFixture() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL)");
  return {
    exec: async (sql: string) => {
      sqlite.exec(sql);
    },
    all: async (sql: string, ...params: any[]) => sqlite.prepare(sql).all(...params),
    get: async (sql: string, ...params: any[]) => sqlite.prepare(sql).get(...params),
    run: async (sql: string, ...params: any[]) => sqlite.prepare(sql).run(...params),
    prepare(sql: string) {
      const statement = sqlite.prepare(sql);
      statement.setReturnArrays(true);
      let params: any[] = [];
      let iterator: Iterator<unknown[]> | undefined;
      let row: unknown[] = [];
      return {
        bind(...values: any[]) {
          params = values;
        },
        async stepWithIo() {
          iterator ??= statement.iterate(...params) as Iterator<unknown[]>;
          const next = iterator.next();
          row = next.value ?? [];
          return next.done ? 1 : 2;
        },
        readColumnValue(index: number) {
          return row[index];
        },
        _statement: {
          columnCount: () => statement.columns().length,
          reset: () => {
            iterator = undefined;
          },
        },
        _execLock: null,
        finalize: async () => {},
      };
    },
  } as unknown as TursoDatabase;
}

it("runs the real Turso Drizzle session with positional rows and rollback", async () => {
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
