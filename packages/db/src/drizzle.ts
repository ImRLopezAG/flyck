import { SqliteRemoteDatabase, type SqliteProxyExecutors } from "drizzle-orm/sqlite-proxy";
import { SQLiteRemoteSession, SQLiteProxyTransaction } from "drizzle-orm/sqlite-proxy/session";
import { tursoDatabaseCodecs } from "drizzle-orm/tursodatabase/codecs";
import { SQLiteDialect } from "drizzle-orm/sqlite-core/dialect";
import type { AnyRelations, EmptyRelations } from "drizzle-orm/relations";
import type { DrizzleSQLiteConfig } from "drizzle-orm/sqlite-core/utils";
import type { SQLiteTransactionConfig } from "drizzle-orm/sqlite-core/session";
import type { Database, RunResult } from "./database";
import { DefaultLogger } from "drizzle-orm/logger";

function executors(db: Database): SqliteProxyExecutors<RunResult> {
  return {
    all: (sql, params, mode = "array") => db.query<any>(sql, params, mode),
    get: async (sql, params, mode = "array") => (await db.query<any>(sql, params, mode))[0],
    run: (sql, params) => db.run(sql, ...params),
  };
}

/** Keeps the proxy session's transactions on the callback's locked connection. */
class DatabaseSession<TRelations extends AnyRelations> extends SQLiteRemoteSession<TRelations> {
  constructor(
    private readonly database: Database,
    private readonly dialectConfig: SQLiteDialect,
    private readonly relationConfig: TRelations,
    private readonly config: DrizzleSQLiteConfig<TRelations>,
  ) {
    super(executors(database), dialectConfig, relationConfig, {
      logger:
        config.logger === true ? new DefaultLogger() : typeof config.logger === "object" ? config.logger : undefined,
      paramsInErrors: config.paramsInErrors,
    });
  }
  override transaction<T>(
    fn: (tx: SQLiteProxyTransaction<TRelations>) => Promise<T>,
    options?: SQLiteTransactionConfig,
  ): Promise<T> {
    if (options?.behavior === "concurrent")
      return Promise.reject(new Error("Concurrent transactions are not supported"));
    return this.database.transaction(async (database) => {
      const session = new DatabaseSession(database, this.dialectConfig, this.relationConfig, this.config);
      return fn(new SQLiteProxyTransaction("async", this.dialectConfig, session, this.relationConfig));
    }, options?.behavior ?? "deferred");
  }
}

/** Drizzle's SQLite proxy driver over Flyck's database contract. JIT mapping is disabled for Hermes. */
export function drizzle<TRelations extends AnyRelations = EmptyRelations>(
  client: Database,
  config: DrizzleSQLiteConfig<TRelations> = {},
): SqliteRemoteDatabase<RunResult, TRelations> & { $client: Database } {
  const dialect = new SQLiteDialect({ codecs: config.codecs ?? tursoDatabaseCodecs, useJitMappers: false });
  const relations = (config.relations ?? {}) as TRelations;
  const session = new DatabaseSession(client, dialect, relations, config);
  return Object.assign(new SqliteRemoteDatabase<RunResult, TRelations>("async", dialect, session, relations), {
    $client: client,
  });
}
