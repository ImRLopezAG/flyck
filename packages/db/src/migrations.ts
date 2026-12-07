import { withDatabaseLock } from "./connection";
import type { Database } from "./database";

export interface BundledMigration {
  name: string;
  hash: string;
  sql: readonly string[];
}
export type MigrationDatabase = Pick<Database, "query" | "exec" | "run" | "transaction">;

/** Runs each generated migration atomically. The journal is committed with its schema change. */
export function runMigrations(db: MigrationDatabase, migrations: readonly BundledMigration[]): Promise<void> {
  return withDatabaseLock(db, async () => {
    await db.exec("CREATE TABLE IF NOT EXISTS __flyck_migrations (name TEXT PRIMARY KEY, hash TEXT NOT NULL)");
    for (const migration of migrations) {
      const [applied] = await db.query("SELECT hash FROM __flyck_migrations WHERE name = ?", [migration.name]);
      if (applied !== undefined) {
        if (applied.hash !== migration.hash)
          throw new Error(`Migration ${migration.name} changed after it was applied`);
        continue;
      }
      try {
        await db.transaction(async (step) => {
          for (const statement of migration.sql) if (statement.trim()) await step.exec(statement);
          await step.run("INSERT INTO __flyck_migrations (name, hash) VALUES (?, ?)", migration.name, migration.hash);
        });
      } catch (cause) {
        throw new Error(`Migration ${migration.name} failed`, { cause });
      }
    }
  });
}
