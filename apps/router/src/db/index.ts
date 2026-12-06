import { ensureCrypto } from "../native/crypto";

// TanStack DB needs crypto.getRandomValues, which the Nitro UI runtime lacks.
ensureCrypto();

export { turso } from "./turso";
export type { TursoDatabase, TursoOptions } from "./turso";
export { drizzle } from "./drizzle";
export { runMigrations } from "./migrations";
export type { BundledMigration, MigrationDatabase } from "./migrations";
export { registerDatabaseStartup } from "./startup";
export { TursoSQLiteDriver, createTursoPersistence } from "./persistence";
export type { TursoPersistenceOptions } from "./persistence";
export { tursoCollectionOptions, mmkvCollectionOptions } from "./collections";
export { persistedCollectionOptions } from "@tanstack/db-sqlite-persistence-core";
export { createSync, syncDatabase } from "./sync";
export type { SyncPolicy, SyncDatabase } from "./sync";
export { createOutbox, mmkvMutationStorage } from "./outbox";
export type { OutboxContext } from "./outbox";
export { useSyncStatus } from "../state/sync";
export { databaseChanged } from "./syncEvents";
