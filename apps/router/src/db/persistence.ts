import {
  createSQLiteCorePersistenceAdapter,
  SingleProcessCoordinator,
  SQLITE_DRIVER_SHARED_LOGICAL_SCHEDULING_KEY,
} from "@tanstack/db-sqlite-persistence-core";
import type {
  SQLiteDriver,
  SQLiteCoreAdapterOptions,
  PersistedCollectionPersistence,
  PersistedCollectionCoordinator,
  PersistedCollectionMode,
} from "@tanstack/db-sqlite-persistence-core";
import type { TursoDatabase } from "./turso";
import { withDatabaseLock } from "./connection";

type BindValues = Parameters<TursoDatabase["all"]> extends [string, ...infer P] ? P : never;
let nextSavepoint = 0;
/** Transaction callbacks must use their supplied driver, including for nested transactions. */
export class TursoSQLiteDriver implements SQLiteDriver {
  readonly [SQLITE_DRIVER_SHARED_LOGICAL_SCHEDULING_KEY]: object;
  constructor(
    private readonly database: TursoDatabase,
    private readonly scoped = false,
  ) {
    this[SQLITE_DRIVER_SHARED_LOGICAL_SCHEDULING_KEY] = database;
  }
  private execute<T>(fn: () => Promise<T>): Promise<T> {
    return this.scoped ? fn() : withDatabaseLock(this.database, fn);
  }
  exec(sql: string): Promise<void> {
    return this.execute(async () => {
      await this.database.exec(sql);
    });
  }
  query<T>(sql: string, params: ReadonlyArray<unknown> = []): Promise<ReadonlyArray<T>> {
    return this.execute(async () => (await this.database.all(sql, ...(params as BindValues))) as T[]);
  }
  run(sql: string, params: ReadonlyArray<unknown> = []): Promise<void> {
    return this.execute(async () => {
      await this.database.run(sql, ...(params as BindValues));
    });
  }
  transaction<T>(fn: (driver: SQLiteDriver) => Promise<T>): Promise<T> {
    if (fn.length === 0)
      return Promise.reject(new Error("Transaction callbacks must accept and use the transaction driver"));
    return this.transactionWithDriver(fn);
  }
  transactionWithDriver<T>(fn: (driver: SQLiteDriver) => Promise<T>): Promise<T> {
    return this.execute(async () => {
      const savepoint = `nitro_db_${++nextSavepoint}`;
      await this.database.exec(this.scoped ? `SAVEPOINT ${savepoint}` : "BEGIN IMMEDIATE");
      try {
        const value = await fn(new TursoSQLiteDriver(this.database, true));
        await this.database.exec(this.scoped ? `RELEASE SAVEPOINT ${savepoint}` : "COMMIT");
        return value;
      } catch (error) {
        try {
          await this.database.exec(this.scoped ? `ROLLBACK TO SAVEPOINT ${savepoint}` : "ROLLBACK");
          if (this.scoped) await this.database.exec(`RELEASE SAVEPOINT ${savepoint}`);
        } catch {
          /* Preserve the initiating failure. */
        }
        throw error;
      }
    });
  }
}
export type TursoPersistenceOptions = Omit<
  SQLiteCoreAdapterOptions,
  "driver" | "schemaVersion" | "schemaMismatchPolicy"
> & {
  database: TursoDatabase;
  coordinator?: PersistedCollectionCoordinator;
  schemaMismatchPolicy?: SQLiteCoreAdapterOptions["schemaMismatchPolicy"];
};
/** Mirrors the official mobile adapter's per-mode, per-schema adapter cache. */
export function createTursoPersistence(options: TursoPersistenceOptions): PersistedCollectionPersistence {
  const { database, coordinator = new SingleProcessCoordinator(), schemaMismatchPolicy, ...base } = options;
  const driver = new TursoSQLiteDriver(database);
  const cache = new Map<string, ReturnType<typeof createSQLiteCorePersistenceAdapter>>();
  const resolve = (mode: PersistedCollectionMode, schemaVersion?: number): PersistedCollectionPersistence => {
    const policy = schemaMismatchPolicy ?? (mode === "sync-present" ? "sync-present-reset" : "sync-absent-error");
    const key = `${policy}:${schemaVersion ?? "default"}`;
    let adapter = cache.get(key);
    if (!adapter) {
      adapter = createSQLiteCorePersistenceAdapter({
        ...base,
        driver,
        schemaMismatchPolicy: policy,
        ...(schemaVersion === undefined ? {} : { schemaVersion }),
      });
      cache.set(key, adapter);
    }
    return { adapter, coordinator };
  };
  return {
    ...resolve("sync-absent"),
    resolvePersistenceForCollection: ({ mode, schemaVersion }) => resolve(mode, schemaVersion),
    resolvePersistenceForMode: (mode) => resolve(mode),
  };
}
