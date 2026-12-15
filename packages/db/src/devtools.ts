// Development-only registry of open databases for @flyck/devtools. Both packages meet on a global
// keyed by `Symbol.for`, so neither imports the other. database.ts calls in here only behind
// `__DEV__`, so release bundles drop this module.
import { withDatabaseLock } from "./connection";

/** The global both packages agree on. Bump `version` when the handle shape changes. */
export const DEVTOOLS_DATABASES = Symbol.for("flyck.db.devtools");
export const DEVTOOLS_DATABASES_VERSION = 1;

/** Rows one read may return, columns it may select, and the deepest offset it may skip to. */
export const DEVTOOLS_READ_LIMITS = { rows: 101, columns: 64, tables: 500, offset: 10_000 } as const;

export interface DevtoolsDatabaseTable {
  name: string;
  kind: "table" | "view";
}

/**
 * A structured, read-only view of one open database. It builds its own SQL from names it checks
 * against the schema; callers can never pass SQL.
 */
export interface DevtoolsDatabaseHandle {
  /** Unique for the process lifetime; a reopened database gets a new one. */
  readonly id: string;
  /** The file's base name, never its directory. */
  readonly name: string;
  readonly closed: boolean;
  tables(): Promise<DevtoolsDatabaseTable[]>;
  columns(table: string): Promise<string[]>;
  /** Up to `limit` rows of `columns`, in rowid order for tables, as arrays in column order. */
  rows(table: string, columns: readonly (string | null)[], limit: number, offset: number): Promise<unknown[][]>;
}

export interface DevtoolsDatabaseRegistry {
  version: number;
  handles: Map<string, DevtoolsDatabaseHandle>;
  /** Called after a handle is added or removed. */
  listeners: Set<() => void>;
  next?: number;
}

interface ReadClient {
  all(sql: string, ...params: any[]): Promise<any[]>;
}

/** The shared registry, created by whichever package touches it first. */
export function devtoolsDatabases(): DevtoolsDatabaseRegistry | undefined {
  const scope = globalThis as unknown as Record<symbol, DevtoolsDatabaseRegistry | undefined>;
  const existing = scope[DEVTOOLS_DATABASES];
  if (existing !== undefined) return existing.version === DEVTOOLS_DATABASES_VERSION ? existing : undefined;
  const created: DevtoolsDatabaseRegistry = {
    version: DEVTOOLS_DATABASES_VERSION,
    handles: new Map(),
    listeners: new Set(),
  };
  scope[DEVTOOLS_DATABASES] = created;
  return created;
}

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
const internal = (name: string) => name.toLowerCase().startsWith("sqlite_");
const baseName = (path: string) => path.split(/[?#]/)[0]!.split(/[\\/]/).pop()?.slice(0, 256) || "database";

/**
 * Lists `lock`'s database for the devtools until the returned function runs. Reads queue behind the
 * app's own work on the same lock, so they never observe a transaction half done.
 */
export function registerDevtoolsDatabase(lock: object, client: ReadClient, path: string): () => void {
  const registry = devtoolsDatabases();
  if (registry === undefined) return () => {};
  registry.next = (registry.next ?? 0) + 1;
  const id = `db-${registry.next}`;
  let closed = false;
  const read = (sql: string, ...params: unknown[]) => {
    if (closed) return Promise.reject(new Error("The database is closed."));
    return withDatabaseLock(lock, () => {
      if (closed) throw new Error("The database is closed.");
      return client.all(sql, ...params);
    });
  };
  const tables = async (): Promise<DevtoolsDatabaseTable[]> => {
    const rows = (await read(
      "SELECT name, type FROM sqlite_schema WHERE type IN ('table', 'view') ORDER BY name LIMIT ?",
      DEVTOOLS_READ_LIMITS.tables,
    )) as {
      name: unknown;
      type: unknown;
    }[];
    return rows
      .flatMap((row) =>
        typeof row.name === "string" && !internal(row.name)
          ? [{ name: row.name, kind: row.type === "view" ? "view" : "table" } as const]
          : [],
      )
      .slice(0, DEVTOOLS_READ_LIMITS.tables);
  };
  const kindOf = async (table: string) => {
    const [row] =
      typeof table === "string" && !internal(table)
        ? ((await read("SELECT type FROM sqlite_schema WHERE type IN ('table', 'view') AND name = ?", table)) as {
            type: unknown;
          }[])
        : [];
    if (row === undefined) throw new Error(`No table or view named ${JSON.stringify(table)}.`);
    return row.type === "view" ? "view" : "table";
  };
  const columns = async (table: string) => {
    await kindOf(table);
    // The name was just found in the schema, so quoting it is enough here.
    const rows = (await read(`PRAGMA table_info(${quote(table)})`)) as { name: unknown }[];
    return rows.flatMap((row) => (typeof row.name === "string" ? [row.name] : []));
  };
  const handle: DevtoolsDatabaseHandle = {
    id,
    name: baseName(path),
    get closed() {
      return closed;
    },
    tables,
    columns,
    async rows(table, wanted, limit, offset) {
      if (!Number.isInteger(limit) || limit < 1 || limit > DEVTOOLS_READ_LIMITS.rows)
        throw new RangeError(`limit must be an integer from 1 to ${DEVTOOLS_READ_LIMITS.rows}`);
      if (!Number.isInteger(offset) || offset < 0 || offset > DEVTOOLS_READ_LIMITS.offset)
        throw new RangeError(`offset must be an integer from 0 to ${DEVTOOLS_READ_LIMITS.offset}`);
      if (wanted.length === 0 || wanted.length > DEVTOOLS_READ_LIMITS.columns)
        throw new RangeError(`select 1 to ${DEVTOOLS_READ_LIMITS.columns} columns`);
      const kind = await kindOf(table);
      const known = new Set(await columns(table));
      for (const column of wanted)
        if (column !== null && !known.has(column))
          throw new Error(`No column named ${JSON.stringify(column)} in ${table}.`);
      // Every name was just read from the schema; quoting keeps unusual ones intact.
      // Bound the native result itself. A page may contain large attachments or
      // documents. A null selection stands for a withheld column.
      const list = wanted
        .map((column, index) => {
          if (column === null) return `NULL AS c${index}`;
          const value = quote(column);
          return `CASE typeof(${value}) WHEN 'blob' THEN length(${value}) WHEN 'text' THEN substr(${value},1,161) ELSE ${value} END AS c${index}, typeof(${value}) = 'blob' AS b${index}`;
        })
        .join(", ");
      const order = kind === "table" && (await hasRowid(table)) ? " ORDER BY rowid" : "";
      const rows = (await read(
        `SELECT ${list} FROM ${quote(table)}${order} LIMIT ? OFFSET ?`,
        limit,
        offset,
      )) as Record<string, unknown>[];
      return rows.map((row) =>
        wanted.map((_, index) => (row[`b${index}`] ? { blob: Number(row[`c${index}`]) } : row[`c${index}`])),
      );
    },
  };
  async function hasRowid(table: string) {
    const [row] = (await read("SELECT sql FROM sqlite_schema WHERE name = ?", table)) as { sql: unknown }[];
    const sql = typeof row?.sql === "string" ? row.sql : "";
    return !/\bWITHOUT\s+ROWID\b/i.test(sql) && !/^\s*CREATE\s+VIRTUAL\b/i.test(sql);
  }
  const notify = () => {
    for (const listener of registry.listeners) {
      try {
        listener();
      } catch {
        /* A devtools listener must not break the app. */
      }
    }
  };
  registry.handles.set(id, handle);
  notify();
  return () => {
    if (closed) return;
    closed = true;
    registry.handles.delete(id);
    notify();
  };
}
