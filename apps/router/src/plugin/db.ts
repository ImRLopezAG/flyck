import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { Plugin } from "rolldown";
import type { BundledMigration } from "../db/migrations";
import { resolveRouterEntry } from "./options";

const VIRTUAL = "virtual:nitro-router/db";
const RESOLVED = "\0nitro-router:db";
export interface DatabasePluginOptions {
  /** App module default-exporting a Turso database, Drizzle database, or a promise for either. */
  database: string;
  /** drizzle-kit generate output directory. */
  migrations?: string;
  /** Must match nitro-router/plugin's routerEntry: relative to the generated route tree. */
  routerEntry?: string;
  /** Must match nitro-router/plugin's generatedRouteTree when that is not the default. */
  generatedRouteTree?: string;
}

/** Reads Drizzle 1.0's timestamped migration folders; never executes drizzle-kit at runtime. */
export async function bundleMigrations(directory: string): Promise<BundledMigration[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  if (entries.some((entry) => entry.name === "meta")) {
    throw new Error("Upgrade legacy migrations with drizzle-kit up before bundling");
  }
  const migrations: BundledMigration[] = [];
  for (const entry of entries.filter((entry) => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const sql = await readFile(join(directory, entry.name, "migration.sql"), "utf8");
    migrations.push({
      name: entry.name,
      hash: createHash("sha256").update(sql).digest("hex"),
      sql: sql.split("--> statement-breakpoint"),
    });
  }
  return migrations;
}

/** Bundles generated SQL and registers it with the root's first-load splash latch. */
export default function databasePlugin(context: { root: string }, options: DatabasePluginOptions): Plugin {
  if (!options || typeof options.database !== "string")
    throw new Error("nitro-router/plugin/db requires a database module");
  const directory = resolve(context.root, options.migrations ?? "drizzle");
  const routerEntry = resolveRouterEntry(context.root, options);
  const database = resolve(context.root, options.database);
  return {
    name: "nitro-router:db",
    resolveId(source) {
      return source === VIRTUAL ? RESOLVED : null;
    },
    transform(source, id) {
      if (id.split("?")[0] !== routerEntry) return null;
      return { code: `import ${JSON.stringify(VIRTUAL)};\n${source}`, map: null };
    },
    async load(id) {
      if (id !== RESOLVED) return null;
      const migrations = await bundleMigrations(directory);
      this.addWatchFile(directory);
      for (const migration of migrations) this.addWatchFile(join(directory, migration.name, "migration.sql"));
      return `import { registerDatabaseStartup, runMigrations } from "nitro-router/db";
registerDatabaseStartup(${JSON.stringify(database)}, async () => {
  const module = await import(${JSON.stringify(database)});
  const db = await module.default;
  await runMigrations(db.$client ?? db, ${JSON.stringify(migrations)});
});`;
    },
  };
}
