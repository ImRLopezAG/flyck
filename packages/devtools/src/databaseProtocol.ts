// The Database panel's commands and state. Pure: the panel page is bundled from source, so this
// module imports nothing.

/** Rows per preview page, columns per preview, and the deepest offset a preview may start at. */
export const DATABASE_LIMITS = {
  rows: 25,
  columns: 32,
  tables: 200,
  offset: 10_000,
  /** Characters of one text value before it is cut short. */
  text: 160,
  /** Characters of a database, table or column name the panel accepts. */
  name: 256,
  /** How long one read may wait for the database before the preview gives up. */
  timeoutMs: 5000,
} as const;

/** What the panel asks the window's database inspector to do. Never SQL. */
export type DatabaseCommand =
  /** Lists the open databases and their tables again, and re-reads the shown preview. */
  | { type: "database"; action: "refresh" }
  /** Reads one page of a table or view, starting at `offset` rows. */
  | { type: "database"; action: "preview"; database: string; table: string; offset: number }
  /** Drops the shown preview. */
  | { type: "database"; action: "clear" };

/**
 * One previewed value: text (cut short past DATABASE_LIMITS.text), a number, null, a blob by size
 * only, or a value withheld because its column name or its shape looks sensitive.
 */
export type DatabaseCell = string | number | null | { blob: number } | { redacted: "column" | "value" };

export interface DatabaseTableSummary {
  name: string;
  kind: "table" | "view";
}

export interface DatabaseSummary {
  /** Opaque and never reused: a reopened database gets a new one. */
  id: string;
  /** The file's base name. */
  name: string;
  /** Undefined until the first refresh lists them. */
  tables?: DatabaseTableSummary[];
  /** Whether more tables exist than DATABASE_LIMITS.tables. */
  tablesTruncated?: boolean;
  error?: string;
}

export interface DatabasePreview {
  database: string;
  table: string;
  columns: string[];
  /** Columns past DATABASE_LIMITS.columns, left out of the preview. */
  omittedColumns: number;
  rows: DatabaseCell[][];
  offset: number;
  /** Whether another page follows. */
  more: boolean;
  /** Milliseconds since the epoch, when these rows were read. Previews never update by themselves. */
  at: number;
}

export interface DatabaseState {
  /** False when this build has no @flyck/db development registry. */
  available: boolean;
  databases: DatabaseSummary[];
  /** True while a refresh or preview read is running. */
  loading: boolean;
  preview?: DatabasePreview;
  /** Why the last command failed, such as a closed database or a timed out read. */
  error?: string;
}

const isName = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= DATABASE_LIMITS.name;

/** The database command in an untrusted message, or undefined when it is not a well-formed one. */
export function parseDatabase(value: unknown): DatabaseCommand | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const command = value as Record<string, unknown>;
  if (command.type !== "database") return undefined;
  switch (command.action) {
    case "refresh":
    case "clear":
      return { type: "database", action: command.action };
    case "preview": {
      const { database, table, offset } = command;
      if (!isName(database) || !isName(table)) return undefined;
      if (typeof offset !== "number" || !Number.isInteger(offset) || offset < 0 || offset > DATABASE_LIMITS.offset)
        return undefined;
      return { type: "database", action: "preview", database, table, offset };
    }
    default:
      return undefined;
  }
}
