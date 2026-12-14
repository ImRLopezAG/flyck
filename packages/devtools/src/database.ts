// The window side of the Database panel: lists the databases @flyck/db registers in development and
// reads bounded, redacted pages of their tables on the panel's explicit request. It never imports
// @flyck/db; both meet on a global keyed by `Symbol.for`, whose shape is restated here.
import {
  DATABASE_LIMITS,
  type DatabaseCell,
  type DatabaseCommand,
  type DatabasePreview,
  type DatabaseState,
  type DatabaseSummary,
} from "./databaseProtocol";

const REGISTRY = Symbol.for("flyck.db.devtools");
const REGISTRY_VERSION = 1;

/** What @flyck/db registers per open database (see packages/db/src/devtools.ts). */
interface Handle {
  readonly id: string;
  readonly name: string;
  readonly closed: boolean;
  tables(): Promise<{ name: string; kind: "table" | "view" }[]>;
  columns(table: string): Promise<string[]>;
  rows(table: string, columns: readonly (string | null)[], limit: number, offset: number): Promise<unknown[][]>;
}
interface Registry {
  version: number;
  handles: Map<string, Handle>;
  listeners: Set<() => void>;
  next?: number;
}

/** The shared registry, created here when the database package has not loaded yet. */
function registry(): Registry | undefined {
  const scope = globalThis as unknown as Record<symbol, Registry | undefined>;
  const existing = scope[REGISTRY];
  if (existing !== undefined) return existing.version === REGISTRY_VERSION ? existing : undefined;
  const created: Registry = { version: REGISTRY_VERSION, handles: new Map(), listeners: new Set() };
  scope[REGISTRY] = created;
  return created;
}

export interface DatabaseInspector {
  state(): DatabaseState;
  run(command: DatabaseCommand): void;
  /** Stops listening and ignores reads still running. Idempotent. */
  dispose(): void;
}

const STALE = "That database closed or was reopened. Refresh to list the open databases.";

class Superseded extends Error {}
class InspectionError extends Error {}

export function createDatabaseInspector(publish: () => void): DatabaseInspector {
  const shared = registry();
  let disposed = false;
  /** Bumped by every command, so a slower earlier read never overwrites a newer answer. */
  let generation = 0;
  let state: DatabaseState = { available: shared !== undefined, databases: [], loading: false };

  const update = (next: Partial<DatabaseState>) => {
    state = { ...state, ...next };
  };
  const emit = () => {
    if (!disposed) publish();
  };

  /** Lists the registered handles, keeping tables already read, and drops a preview of a closed one. */
  function sync() {
    const known = new Map(state.databases.map((database) => [database.id, database]));
    const databases: DatabaseSummary[] = [];
    for (const handle of shared?.handles.values() ?? []) {
      if (handle.closed) continue;
      databases.push(known.get(handle.id) ?? { id: handle.id, name: handle.name });
    }
    update({ databases });
    if (state.preview !== undefined && !databases.some((database) => database.id === state.preview!.database))
      update({ preview: undefined, error: STALE });
  }
  const onRegistry = () => {
    if (disposed) return;
    sync();
    emit();
  };
  shared?.listeners.add(onRegistry);
  sync();

  const live = (id: string) => {
    const handle = shared?.handles.get(id);
    return handle === undefined || handle.closed ? undefined : handle;
  };

  /** Waits for `read`, failing after the time limit, and throws Superseded once `token` is old. */
  async function guarded<T>(token: number, read: () => Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const value = await Promise.race([
        read(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new InspectionError("The database stayed busy. Try again when the app is idle.")),
            DATABASE_LIMITS.timeoutMs,
          );
        }),
      ]);
      if (disposed || token !== generation) throw new Superseded();
      return value;
    } catch (error) {
      if (disposed || token !== generation) throw new Superseded();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async function readPreview(token: number, id: string, table: string, offset: number): Promise<DatabasePreview> {
    const handle = live(id);
    if (handle === undefined) throw new InspectionError(STALE);
    const columns = await guarded(token, () => handle.columns(table));
    if (columns.length === 0) throw new Error(`${table} has no columns to show.`);
    const shown = columns.slice(0, DATABASE_LIMITS.columns);
    const selection = shown.map((column) => (sensitiveColumn(column) ? null : column));
    const rows = await guarded(token, () => handle.rows(table, selection, DATABASE_LIMITS.rows + 1, offset));
    if (live(id) === undefined) throw new InspectionError(STALE);

    return {
      database: id,
      table,
      columns: shown,
      omittedColumns: columns.length - shown.length,
      rows: rows
        .slice(0, DATABASE_LIMITS.rows)
        .map((row) => shown.map((_, index) => (selection[index] === null ? { redacted: "column" } : cell(row[index])))),
      offset,
      more: rows.length > DATABASE_LIMITS.rows,
      at: Date.now(),
    };
  }

  async function refresh(token: number) {
    const databases: DatabaseSummary[] = [];
    for (const { id, name } of state.databases) {
      const handle = live(id);
      if (handle === undefined) continue;
      try {
        const tables = await guarded(token, () => handle.tables());
        databases.push({
          id,
          name,
          tables: tables.slice(0, DATABASE_LIMITS.tables).map((table) => ({
            name: table.name.slice(0, DATABASE_LIMITS.name),
            kind: table.kind === "view" ? "view" : "table",
          })),
          tablesTruncated: tables.length > DATABASE_LIMITS.tables,
        });
      } catch (error) {
        if (error instanceof Superseded) throw error;
        databases.push({ id, name, error: message(error) });
      }
    }
    update({ databases });
    sync();
    const shown = state.preview;
    if (shown === undefined) return;
    if (live(shown.database) === undefined) {
      update({ preview: undefined, error: STALE });
      return;
    }
    update({ preview: await readPreview(token, shown.database, shown.table, shown.offset) });
  }

  async function perform(token: number, command: DatabaseCommand) {
    try {
      if (command.action === "refresh") await refresh(token);
      else if (command.action === "preview") {
        if (live(command.database) === undefined) {
          update({ preview: undefined });
          throw new InspectionError(STALE);
        }
        update({ preview: await readPreview(token, command.database, command.table, command.offset) });
      }
      update({ loading: false });
    } catch (error) {
      if (error instanceof Superseded) return;
      update({ loading: false, error: message(error) });
    }
    emit();
  }

  return {
    state: () => state,
    run(command) {
      if (disposed) return;
      const token = ++generation;
      sync();
      if (command.action === "clear") {
        update({ preview: undefined, error: undefined, loading: false });
        emit();
        return;
      }
      update({ loading: true, error: undefined });
      emit();
      void perform(token, command);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      generation++;
      shared?.listeners.delete(onRegistry);
      state = { available: false, databases: [], loading: false };
    },
  };
}

function message(error: unknown) {
  // Native errors can include SQL, database paths or values.
  return error instanceof InspectionError ? error.message : "The read failed. Refresh and select an available table.";
}

// Whole words of a column name, split at case changes and separators: `refreshToken` → refresh, token.
const SENSITIVE_WORDS = new Set([
  "password",
  "passwd",
  "passphrase",
  "pass",
  "pwd",
  "secret",
  "token",
  "auth",
  "authorization",
  "apikey",
  "credential",
  "cookie",
  "session",
  "salt",
  "hash",
  "otp",
  "pin",
  "ssn",
  "cvv",
  "cvc",
  "iban",
  "signature",
  "passcode",
  "key",
]);
const SENSITIVE_PAIRS = [
  ["api", "key"],
  ["private", "key"],
  ["secret", "key"],
  ["access", "key"],
  ["card", "number"],
] as const;

/** Whether a column's name says its values are secrets, so the preview withholds all of them. */
export function sensitiveColumn(name: string): boolean {
  const words = name
    .replaceAll(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .replaceAll(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (words.some((word) => SENSITIVE_WORDS.has(word) || (word.endsWith("s") && SENSITIVE_WORDS.has(word.slice(0, -1)))))
    return true;
  return SENSITIVE_PAIRS.some(([first, second]) =>
    words.some((word, index) => word === first && words[index + 1] === second),
  );
}

const SECRET_VALUE = [
  /(?:password|secret|token|api[_-]?key|authorization|cookie|credential|session)["']?\s*[:=]/i,
  /^eyJ[\w-]{4,}\.[\w-]{4,}\./, // JWT
  /^bearer\s+\S/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /^(sk|rk)_(live|test)_\w{8,}/,
  /^gh[pousr]_\w{20,}/,
  /^xox[abprs]-[\w-]{10,}/,
  /^AKIA[0-9A-Z]{16}$/,
];

/** One value as the panel may show it: bounded, with blobs by size and secret-shaped text withheld. */
export function cell(value: unknown): DatabaseCell {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : String(value);
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string") {
    if (SECRET_VALUE.some((pattern) => pattern.test(value.trim()))) return { redacted: "value" };
    return value.length > DATABASE_LIMITS.text ? `${value.slice(0, DATABASE_LIMITS.text - 1)}…` : value;
  }
  if (typeof value === "object" && "blob" in value && typeof value.blob === "number") return { blob: value.blob };
  if (value instanceof ArrayBuffer) return { blob: value.byteLength };
  if (ArrayBuffer.isView(value)) return { blob: value.byteLength };
  return { redacted: "value" };
}
