import { DatabaseSync } from "node:sqlite";
import { databaseFromClient, type DatabaseClient } from "../../src/database";
/** CPU contract fixture: the shape of the pinned SDK's Statement and database. */
export function rawFixture() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL)");
  return {
    pull: async () => true,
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
  } as unknown as DatabaseClient;
}

export const sdkFixture = () => databaseFromClient(rawFixture());
