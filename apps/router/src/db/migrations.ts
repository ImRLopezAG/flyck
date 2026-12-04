import { withDatabaseLock } from "./connection";

export interface BundledMigration {
  name: string;
  hash: string;
  sql: readonly string[];
}
export interface MigrationDatabase {
  exec(sql: string): Promise<void>;
  all(sql: string, ...params: any[]): Promise<any[]>;
  run(sql: string, ...params: any[]): Promise<unknown>;
}

/** Runs each generated migration atomically. The journal is committed with its schema change. */
export function runMigrations(db: MigrationDatabase, migrations: readonly BundledMigration[]): Promise<void> {
  return withDatabaseLock(db, async () => {
    await db.exec("CREATE TABLE IF NOT EXISTS __nitro_router_migrations (name TEXT PRIMARY KEY, hash TEXT NOT NULL)");
    for (const migration of migrations) {
      const [applied] = await db.all("SELECT hash FROM __nitro_router_migrations WHERE name = ?", migration.name);
      if (applied !== undefined) {
        if (applied.hash !== migration.hash)
          throw new Error(`Migration ${migration.name} changed after it was applied`);
        continue;
      }
      await db.exec("BEGIN IMMEDIATE");
      try {
        for (const statement of migration.sql) {
          if (statement.trim()) await db.exec(statement);
        }
        await db.run(
          "INSERT INTO __nitro_router_migrations (name, hash) VALUES (?, ?)",
          migration.name,
          migration.hash,
        );
        await db.exec("COMMIT");
      } catch (cause) {
        await db.exec("ROLLBACK");
        throw new Error(`Migration ${migration.name} failed`, { cause });
      }
    }
  });
}
