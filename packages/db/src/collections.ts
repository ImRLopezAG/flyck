import { localStorageCollectionOptions } from "@tanstack/db";
import type { CollectionConfig, LocalStorageCollectionConfig } from "@tanstack/db";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import { and, eq, type InferSelectModel } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import type { SqliteRemoteDatabase } from "drizzle-orm/sqlite-proxy";
import type { MMKV } from "nitro-mmkv";
import { NitroModules } from "nitro-core";
import type { Database } from "./database";
import { databaseChanged, observeDatabasePull } from "./syncEvents";

/** Refresh listeners per database, keyed by the table each collection reads. */
const observers = new WeakMap<Database, Map<() => Promise<void>, string>>();
function watchDatabase(db: Database, table: string, listener: () => Promise<void>): () => void {
  let listeners = observers.get(db);
  if (!listeners) {
    listeners = new Map();
    observers.set(db, listeners);
    // A pull can change any table, so it refreshes every collection.
    observeDatabasePull(db, () => refreshDatabase(db));
  }
  listeners.set(listener, table);
  return () => {
    listeners.delete(listener);
  };
}
/** Re-reads the collections of `table`, or of every table when omitted. */
async function refreshDatabase(db: Database, table?: string): Promise<void> {
  const listeners = [...(observers.get(db) ?? [])].filter(([, name]) => table === undefined || name === table);
  await Promise.all(listeners.map(([listener]) => listener()));
}

export function tursoCollectionOptions<TTable extends SQLiteTable, TKey extends string | number>(options: {
  db: SqliteRemoteDatabase<any, any> & { $client: Database };
  table: TTable;
  getKey: (row: InferSelectModel<TTable>) => TKey;
  id?: string;
}): CollectionConfig<InferSelectModel<TTable>, TKey> {
  type Row = InferSelectModel<TTable>;
  const { db, table, getKey, id } = options;
  const config = getTableConfig(table);
  const columns = Object.entries(table as Record<string, any>).filter(([, column]) => config.columns.includes(column));
  const primary = config.primaryKeys.flatMap((key) => key.columns);
  if (!primary.length) primary.push(...config.columns.filter((column) => column.primary));
  if (!primary.length) throw new Error("Turso collections require a primary key for updates and deletes");
  const where = (row: Row) =>
    and(
      ...primary.map((column) => {
        const property = columns.find(([, value]) => value === column)![0];
        return eq(column, (row as Record<string, unknown>)[property]);
      }),
    );
  return {
    id,
    getKey,
    sync: {
      sync({ begin, write, commit, markReady, fail, reportError }) {
        let active = true;
        let ready = false;
        let queue = Promise.resolve();
        const refresh = () => {
          const next = queue
            .catch(() => {})
            .then(async () => {
              const rows = (await db.select().from(table as never)) as Row[];
              if (!active) return;
              begin({ snapshot: true });
              for (const value of rows) write({ type: "insert", value });
              // Visibility can wait for the optimistic mutation currently calling refresh.
              const visible = commit();
              if (visible !== true)
                void visible.catch((error) => {
                  if (active) fail(error);
                });
              markReady();
              ready = true;
            });
          queue = next;
          return next;
        };
        const stop = watchDatabase(db.$client, config.name, refresh);
        void refresh().catch((error) => {
          if (active) {
            if (ready) reportError(error);
            else fail(error);
          }
        });
        return () => {
          active = false;
          stop();
        };
      },
    },
    onInsert: async ({ transaction }) => {
      await db.transaction(async (tx) => {
        for (const mutation of transaction.mutations) await tx.insert(table).values(mutation.modified as never);
      });
      databaseChanged(db.$client);
      await refreshDatabase(db.$client, config.name);
    },
    onUpdate: async ({ transaction }) => {
      await db.transaction(async (tx) => {
        for (const mutation of transaction.mutations)
          await tx
            .update(table)
            .set(mutation.changes as never)
            .where(where(mutation.original));
      });
      databaseChanged(db.$client);
      await refreshDatabase(db.$client, config.name);
    },
    onDelete: async ({ transaction }) => {
      await db.transaction(async (tx) => {
        for (const mutation of transaction.mutations) await tx.delete(table).where(where(mutation.original));
      });
      databaseChanged(db.$client);
      await refreshDatabase(db.$client, config.name);
    },
  };
}

const stores = new Map<string, NonNullable<LocalStorageCollectionConfig["storage"]>>();
/** Uses TanStack's supported StorageApi; one wrapper per ID preserves same-process notifications. */
export function mmkvCollectionOptions<TSchema extends StandardSchemaV1>(options: {
  id: string;
  schema: TSchema;
  getKey?: (row: StandardSchemaV1.InferOutput<TSchema>) => string | number;
}) {
  let storage = stores.get(options.id);
  if (!storage) {
    let mmkv: MMKV | undefined;
    const open = () => {
      // The same lazy lookup as nitro-mmkv 0.3.0 generated bindings.
      const Constructor = NitroModules.getHybridClass("storage.MMKV") as typeof MMKV;
      return (mmkv ??= new Constructor({ id: options.id }));
    };
    storage = {
      getItem: (key) => open().getString(key) ?? null,
      setItem: (key, value) => open().set(key, value),
      removeItem: (key) => {
        open().remove(key);
      },
    };
    stores.set(options.id, storage);
  }
  return localStorageCollectionOptions({
    id: options.id,
    schema: options.schema,
    storageKey: "flyck:collection",
    storage,
    getKey:
      options.getKey ??
      ((row: any) => {
        if (typeof row.id !== "string" && typeof row.id !== "number")
          throw new Error("MMKV collection rows need an id or a getKey function");
        return row.id;
      }),
  });
}
