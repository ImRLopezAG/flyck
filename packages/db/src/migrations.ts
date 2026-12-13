import { withDatabaseLock } from "./connection";
import type { Database } from "./database";

export interface BundledMigration {
  name: string;
  hash: string;
  sql: readonly string[];
}
export type MigrationDatabase = Pick<Database, "query" | "exec" | "run" | "transaction">;

/** Validate the whole journal and commit all pending schema changes together. */
export function runMigrations(db: MigrationDatabase, migrations: readonly BundledMigration[]): Promise<void> {
  return withDatabaseLock(db, () =>
    db.transaction(async (step) => {
      if (new Set(migrations.map(({ name }) => name)).size !== migrations.length)
        throw new Error("Duplicate migration name");
      await step.exec("CREATE TABLE IF NOT EXISTS __flyck_migrations (name TEXT PRIMARY KEY, hash TEXT NOT NULL)");
      const applied = await step.query("SELECT name, hash FROM __flyck_migrations ORDER BY rowid");
      if (applied.length > migrations.length) throw new Error("Database downgrade refused");
      for (const [index, row] of applied.entries()) {
        const migration = migrations[index]!;
        if (row.name !== migration.name) throw new Error("Migration journal is not a prefix of the bundle");
        if (row.hash !== migration.hash) throw new Error(`Migration ${migration.name} changed after it was applied`);
      }
      for (const migration of migrations.slice(applied.length)) {
        try {
          for (const statement of migration.sql) if (statement.trim()) await step.exec(statement);
          await step.run("INSERT INTO __flyck_migrations (name, hash) VALUES (?, ?)", migration.name, migration.hash);
        } catch (cause) {
          throw new Error(`Migration ${migration.name} failed`, { cause });
        }
      }
    }),
  );
}
