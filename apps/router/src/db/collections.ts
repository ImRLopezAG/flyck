import { localStorageCollectionOptions } from "@tanstack/db";
import type { CollectionConfig, LocalStorageCollectionConfig } from "@tanstack/db";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import { and, eq, type InferSelectModel } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import type { TursoDatabaseDatabase } from "drizzle-orm/tursodatabase";
import type { MMKV } from "nitro-mmkv";
import { NitroModules } from "nitro-core";
import type { TursoDatabase } from "./turso";
import { withDatabaseLock } from "./connection";

const observers = new WeakMap<TursoDatabase, Set<() => Promise<void>>>();
function watchDatabase(db: TursoDatabase, listener: () => Promise<void>): () => void {
  let listeners = observers.get(db);
  if (!listeners) {
    listeners = new Set();
    observers.set(db, listeners);
    const pull = db.pull.bind(db);
    db.pull = async (...args: Parameters<TursoDatabase["pull"]>) => {
      const result = await withDatabaseLock(db, () => pull(...args));
      await refreshDatabase(db);
      return result;
    };
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
async function refreshDatabase(db: TursoDatabase): Promise<void> {
  await Promise.all([...(observers.get(db) ?? [])].map((listener) => listener()));
}

export function tursoCollectionOptions<TTable extends SQLiteTable, TKey extends string | number>(options: {
  db: TursoDatabaseDatabase<any> & { $client: TursoDatabase };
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
        const stop = watchDatabase(db.$client, refresh);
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
      await refreshDatabase(db.$client);
    },
    onUpdate: async ({ transaction }) => {
      await db.transaction(async (tx) => {
        for (const mutation of transaction.mutations)
          await tx
            .update(table)
            .set(mutation.changes as never)
            .where(where(mutation.original));
      });
      await refreshDatabase(db.$client);
    },
    onDelete: async ({ transaction }) => {
      await db.transaction(async (tx) => {
        for (const mutation of transaction.mutations) await tx.delete(table).where(where(mutation.original));
      });
      await refreshDatabase(db.$client);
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
    storageKey: "nitro-router:collection",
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
