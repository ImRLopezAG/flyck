import { TursoDatabaseDatabase, TursoDatabaseSession, tursoDatabaseCodecs } from "drizzle-orm/tursodatabase";
import { SQLiteDialect } from "drizzle-orm/sqlite-core/dialect";
import type { AnyRelations, EmptyRelations } from "drizzle-orm/relations";
import type { DrizzleSQLiteConfig } from "drizzle-orm/sqlite-core/utils";
import type { TursoDatabase } from "./turso";
import { withDatabaseLock } from "./connection";
import { DefaultLogger } from "drizzle-orm/logger";

/** The pinned 0.8.4 Statement internals used to preserve positional rows, including duplicate names. */
interface NativeStatementBridge {
  bind(...params: any[]): unknown;
  stepWithIo(): Promise<number>;
  readColumnValue(index: number): unknown;
  _statement: { reset(): void; columnCount(): number };
  _execLock: { acquire(): Promise<void>; release(): void } | null;
}

interface DrizzleClient {
  exec: TursoDatabase["exec"];
  all: TursoDatabase["all"];
  get: TursoDatabase["get"];
  run: TursoDatabase["run"];
  prepare(sql: string): {
    raw(value: boolean): ReturnType<DrizzleClient["prepare"]>;
    safeIntegers(value: boolean): ReturnType<DrizzleClient["prepare"]>;
    all(...params: any[]): Promise<unknown>;
    get(...params: any[]): Promise<unknown>;
    run(...params: any[]): ReturnType<TursoDatabase["run"]>;
  };
  transactionAsync<T>(
    fn: (transaction: DrizzleClient) => Promise<T>,
  ): (() => Promise<T>) & Record<"deferred" | "immediate" | "exclusive", () => Promise<T>>;
}
function clientFor(db: TursoDatabase, inTransaction = false): DrizzleClient {
  const run = <T>(operation: () => Promise<T>) => (inTransaction ? operation() : withDatabaseLock(db, operation));
  const client: DrizzleClient = {
    exec: (sql: string) => run(() => db.exec(sql)),
    all: (sql: string, ...params: any[]) => run(() => db.all(sql, ...params)),
    get: (sql: string, ...params: any[]) => run(() => db.get(sql, ...params)),
    run: (sql: string, ...params: any[]) => run(() => db.run(sql, ...params)),
    prepare(sql: string) {
      let arrays = false;
      let integers = false;
      const query = async (params: any[], first: boolean) =>
        run(async () => {
          const statement = db.prepare(sql);
          if (!arrays) {
            try {
              return first ? await statement.get(...params) : await statement.all(...params);
            } finally {
              await statement.finalize();
            }
          }
          const bridge = statement as unknown as NativeStatementBridge;
          await bridge._execLock?.acquire();
          try {
            bridge.bind(...params);
            const rows: unknown[][] = [];
            for (;;) {
              const status = await bridge.stepWithIo();
              if (status === 1) break;
              if (status !== 2) throw new Error(`Turso statement failed with status ${status}`);
              const row = Array.from({ length: bridge._statement.columnCount() }, (_, i) => {
                const value = bridge.readColumnValue(i);
                if (integers && typeof value === "number" && Number.isInteger(value)) {
                  if (!Number.isSafeInteger(value))
                    throw new RangeError("Turso 0.8.4 cannot return this integer without precision loss");
                }
                return value;
              });
              rows.push(row);
              if (first) break;
            }
            return first ? rows[0] : rows;
          } finally {
            bridge._statement.reset();
            bridge._execLock?.release();
            await statement.finalize();
          }
        });
      return {
        raw(value: boolean) {
          arrays = value;
          return this;
        },
        safeIntegers(value: boolean) {
          integers = value;
          return this;
        },
        all: (...params: any[]) => query(params, false),
        get: (...params: any[]) => query(params, true),
        run: (...params: any[]) => client.run(sql, ...params),
      };
    },
    transactionAsync<T>(fn: (transaction: DrizzleClient) => Promise<T>) {
      const transaction = (behavior = "deferred") =>
        run(async () => {
          await db.exec(`BEGIN ${behavior}`);
          try {
            const value = await fn(clientFor(db, true));
            await db.exec("COMMIT");
            return value;
          } catch (error) {
            await db.exec("ROLLBACK");
            throw error;
          }
        });
      return Object.assign(() => transaction(), {
        deferred: () => transaction(),
        immediate: () => transaction("immediate"),
        exclusive: () => transaction("exclusive"),
      });
    },
  };
  return client;
}

/** Drizzle's Turso session, without importing its Node database constructor. */
export function drizzle<TRelations extends AnyRelations = EmptyRelations>(
  client: TursoDatabase,
  config: DrizzleSQLiteConfig<TRelations> = {},
): TursoDatabaseDatabase<TRelations> & { $client: TursoDatabase } {
  const dialect = new SQLiteDialect({ codecs: config.codecs ?? tursoDatabaseCodecs, useJitMappers: false });
  const relations = (config.relations ?? {}) as TRelations;
  const session = new TursoDatabaseSession(clientFor(client) as never, dialect, relations, {
    logger:
      config.logger === true ? new DefaultLogger() : typeof config.logger === "object" ? config.logger : undefined,
    paramsInErrors: config.paramsInErrors,
  });
  return Object.assign(new TursoDatabaseDatabase("async", dialect, session, relations), { $client: client });
}
