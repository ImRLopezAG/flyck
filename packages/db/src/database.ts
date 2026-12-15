import { withDatabaseLock } from "./connection";
// perf — begin
import { perfActive, perfNow, recordPerf, type DatabaseOperation } from "flyck/kit";
/** Defined by the bundler: true in development, false in release builds, which drop the profiler. */
declare const __DEV__: boolean;
/**
 * Runs `operation` behind `lock` and reports its kind, outcome, queue wait, duration and row count
 * to the development stream. Never the SQL, parameters or values.
 */
function profiled<T>(
  operation: DatabaseOperation,
  lock: (body: () => Promise<T>) => Promise<T>,
  body: () => Promise<T>,
): Promise<T> {
  const start = perfNow();
  let started: number | undefined;
  const settle = (outcome: "ok" | "error", rows?: number) => {
    const end = perfNow();
    recordPerf({
      kind: "query",
      source: "js",
      operation,
      outcome,
      durationMs: end - start,
      waitMs: (started ?? end) - start,
      rows,
    });
  };
  let pending: Promise<T>;
  try {
    pending = lock(() => {
      started = perfNow();
      return body();
    });
  } catch (error) {
    settle("error");
    throw error;
  }
  return pending.then(
    (value) => {
      settle("ok", operation === "query" && Array.isArray(value) ? value.length : undefined);
      return value;
    },
    (error: unknown) => {
      settle("error");
      throw error;
    },
  );
}
// perf — end
// devtools — begin
import { registerDevtoolsDatabase } from "./devtools";
// devtools — end

export type SQLValue = null | string | number | bigint | ArrayBuffer | Uint8Array;
export type Row = Record<string, SQLValue>;
export interface DatabaseOptions {
  path: string;
  url?: string | (() => string | null);
  authToken?: string | (() => Promise<string>);
}
export interface RunResult {
  changes: number;
  lastInsertRowid: number | bigint;
}
export interface DatabaseSyncStatus {
  pushing: boolean;
  pulling: boolean;
  lastSyncedAt?: number;
  error?: unknown;
}
/** Use the callback's database for every operation inside a transaction. */
export interface Database {
  readonly path: string;
  readonly syncStatus: Readonly<DatabaseSyncStatus>;
  query<T = Row>(sql: string, params?: readonly SQLValue[], mode?: "object" | "array"): Promise<T[]>;
  exec(sql: string): Promise<void>;
  run(sql: string, ...params: SQLValue[]): Promise<RunResult>;
  transaction<T>(fn: (database: Database) => Promise<T>, behavior?: "deferred" | "immediate" | "exclusive"): Promise<T>;
  push(): Promise<void>;
  pull(): Promise<boolean>;
  close(): void;
}

/** Private adapter boundary. No SDK types escape the package entries. */
export interface DatabaseClient {
  readonly path?: string;
  exec(sql: string): Promise<unknown>;
  all(sql: string, ...params: any[]): Promise<any[]>;
  run(sql: string, ...params: any[]): Promise<RunResult>;
  prepare(sql: string): unknown;
  push(): Promise<void>;
  pull(): Promise<boolean>;
  close(): void;
}
interface StatementBridge {
  bind(...params: any[]): unknown;
  stepWithIo(): Promise<number>;
  readColumnValue(index: number): unknown;
  finalize(): Promise<unknown>;
  all(...params: any[]): Promise<Record<string, unknown>[]>;
  _statement: { reset(): void; columnCount(): number; columnName(index: number): string | null | undefined };
  _execLock: { acquire(): Promise<void>; release(): void } | null;
}
let nextSavepoint = 0;
function checkedValue(value: unknown): unknown {
  if (typeof value === "number" && Number.isInteger(value) && !Number.isSafeInteger(value))
    throw new RangeError("Turso 0.8.4 cannot return this integer without precision loss");
  return value;
}
export function databaseFromClient(
  client: DatabaseClient,
  path = client.path ?? "app.db",
  /** A reason sync can't work, reported through syncStatus.error from the start. */
  syncUnavailable?: Error,
): Database {
  const status: DatabaseSyncStatus = { pushing: false, pulling: false };
  if (syncUnavailable) status.error = syncUnavailable;
  const measure = async <T>(kind: "pushing" | "pulling", operation: () => Promise<T>) => {
    status[kind] = true;
    try {
      const result = await operation();
      status.lastSyncedAt = Date.now();
      delete status.error;
      return result;
    } catch (error) {
      status.error = error;
      throw error;
    } finally {
      status[kind] = false;
    }
  };
  const scope = (scoped: boolean): Database => {
    // Each scope serializes its own work, so sibling savepoints never interleave;
    // a child scope gets a fresh queue, which keeps real nesting possible.
    const queue = scoped ? {} : client;
    // True while a transaction callback of this scope runs synchronously. A call on this
    // (outer) scope from there would queue behind the transaction awaiting it: a deadlock.
    let entering = false;
    const execute = <T>(fn: () => Promise<T>, operation: DatabaseOperation) => {
      const run = (body: () => Promise<T>) => {
        if (entering)
          return Promise.reject(
            new Error(
              "flyck: a transaction callback used the outer database, which waits for the transaction to finish " +
                "(deadlock). Use the database passed to the callback instead.",
            ),
          );
        return withDatabaseLock(queue, body);
      };
      // perf — begin
      if (typeof __DEV__ !== "undefined" && __DEV__ && perfActive()) return profiled(operation, run, fn);
      // perf — end
      return run(fn);
    };
    return {
      path,
      get syncStatus() {
        return { ...status };
      },
      query<T = Row>(sql: string, params: readonly SQLValue[] = [], mode: "object" | "array" = "object"): Promise<T[]> {
        return execute(async () => {
          if (mode === "object") return (await client.all(sql, ...params)) as T[];
          const statement = client.prepare(sql) as StatementBridge;
          const columns = Array.from({ length: statement._statement.columnCount() }, (_, index) =>
            statement._statement.columnName(index),
          );
          // Unique names: the SDK's bulk read (one native call for all rows), mapped back to arrays by
          // column order. Duplicate names (joins) would collapse in its keyed rows, so those step.
          if (columns.every((name) => typeof name === "string") && new Set(columns).size === columns.length) {
            try {
              const rows = await statement.all(...params);
              return rows.map((row) => columns.map((name) => checkedValue(row[name as string]))) as T[];
            } finally {
              await statement.finalize();
            }
          }
          await statement._execLock?.acquire();
          try {
            statement.bind(...params);
            const rows: unknown[][] = [];
            for (;;) {
              const result = await statement.stepWithIo();
              if (result === 1) break;
              if (result !== 2) throw new Error(`Turso statement failed with status ${result}`);
              rows.push(
                Array.from({ length: columns.length }, (_, index) => checkedValue(statement.readColumnValue(index))),
              );
            }
            return rows as T[];
          } finally {
            statement._statement.reset();
            statement._execLock?.release();
            await statement.finalize();
          }
        }, "query");
      },
      exec: (sql) =>
        execute(async () => {
          await client.exec(sql);
        }, "exec"),
      run: (sql, ...params) => execute(() => client.run(sql, ...params), "run"),
      transaction: (fn, behavior = "immediate") =>
        execute(async () => {
          const name = `flyck_db_${++nextSavepoint}`;
          await client.exec(scoped ? `SAVEPOINT ${name}` : `BEGIN ${behavior}`);
          try {
            const inner = scope(true);
            let pending: ReturnType<typeof fn>;
            entering = true;
            try {
              pending = fn(inner);
            } finally {
              entering = false;
            }
            const value = await pending;
            await client.exec(scoped ? `RELEASE SAVEPOINT ${name}` : "COMMIT");
            return value;
          } catch (error) {
            try {
              await client.exec(scoped ? `ROLLBACK TO SAVEPOINT ${name}` : "ROLLBACK");
              if (scoped) await client.exec(`RELEASE SAVEPOINT ${name}`);
            } catch {
              /* Preserve the callback's failure. */
            }
            throw error;
          }
        }, "transaction"),
      push: () => execute(() => measure("pushing", () => client.push()), "push"),
      pull: () => execute(() => measure("pulling", () => client.pull()), "pull"),
      close: () => client.close(),
    };
  };
  const database = scope(false);
  // devtools — begin
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    // Shares the root scope's queue (the client), so devtools reads wait for app transactions.
    const unregister = registerDevtoolsDatabase(client, client, path);
    database.close = () => {
      unregister();
      client.close();
    };
  }
  // devtools — end
  return database;
}

/** Opens local storage; specifying a URL explicitly opts into Turso sync. */
export async function open(options: DatabaseOptions = { path: "app.db" }): Promise<Database> {
  const { openTurso } = await import("./turso");
  return openTurso(options);
}
