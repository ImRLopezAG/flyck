# @flyck/db

Local SQLite databases, Drizzle, TanStack DB collections and optional sync for Flyck.
Install this package directly in the app and add `"@flyck/db/plugin"` to `app.json`'s
`bundler.plugins`. Run `flyck setup` and `nitro-ui prepare`.

```ts
import { open, drizzle } from "@flyck/db";

const database = await open({ path: "notes.db" });
await database.exec("CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, title TEXT)");
await database.transaction(async (tx) => {
  await tx.run("INSERT INTO notes VALUES (?, ?)", 1, "Offline");
});
const rows = await database.query("SELECT * FROM notes");
const orm = drizzle(database);
```

`Database` exposes `query`, `exec`, `run`, `transaction`, `push`, `pull`,
`syncStatus`, `path` and `close`. `open` (also exported as `turso`) opens it.
`query(sql, params, "array")` preserves positional rows, including duplicate column
names; its default returns named rows. Always use the supplied transaction object
inside a callback. The connection serializes other work until that transaction ends.
`syncStatus` is a snapshot of the connection's current sync operation, last success
and last error; `useSyncStatus` reports the shared scheduler and outbox status.
Without a URL, opening a database does not set up networking or schedule sync.

This package currently retains Turso's C++ binding. A later Rust driver will replace
that binding behind the same `Database` API. Native statement and SDK client types
are private. The postinstall script links the upstream C++ sources and binaries into
`vendor/`; when installation scripts are disabled, run
`node node_modules/@flyck/db/scripts/prepare-native.mjs` before preparing native apps.
The native module is `FlyckDb`, in the `flyck_db` namespace. Its iOS SDK has only an
arm64 simulator slice; this package's setup step excludes x86_64 simulator builds.

## Stock Turso and sync

Local databases work with stock `@tursodatabase/sync-react-native` 0.8.4. Sync sends its
HTTP through Nitro Networking, via a `setHttpImpl` hook in Turso's IO processor that keeps
headers, request bytes and fresh auth tokens without changing global `fetch`. Stock 0.8.4
doesn't export that hook; the workspace's demo apps add it with
`patches/@tursodatabase%2Fsync-react-native@0.8.4.patch`, which this package never applies to
consumer apps.

Flyck reads the hook from the SDK's module namespace and uses it only when it is a function.
Without it, a database opened with a `url` opens local-only and a development build warns
once. Flyck doesn't fall back to Turso's built-in transport, because that calls the global
`fetch`, which Nitro UI's Hermes runtime doesn't define. Sync on stock Turso needs the hook
upstream.

The optional `nitro-mmkv` peer supplies MMKV collection and mutation storage;
`@tanstack/query-core` supplies the outbox's shared mutation queue. Import
`@flyck/db/register` explicitly in harnesses that skip the app's router entry.

## Offline conflicts and migrations

`createSync({ db, conflictPolicy: "push-first" })` flushes known pending writes before a direct pull. Choose `"reject"` to refuse that pull until an explicit push or sync. Scheduled sync always pushes first. A failed push or a new local edit blocks the pull and keeps the pending marker. Report direct SQL writes with `changed()`.

`createOutbox` retains HTTP 409 and 412 failures by default. Set `conflictPolicy: "server-wins"` only when discarding the local write is intended. An async resolver receives the error and `{ name, value, context }`. Return `"resolved"` after reconciliation, or `"retain"` to keep the failed write. Exceptions use the queue retry rules. Use durable mutation storage and deduplicate by `context.meta.offlineMutationId`. Terminal failures survive restart for manual recovery without automatic resubmission.

`runMigrations` now commits the entire pending batch together. Keep applied names, hashes and order unchanged. Use transaction-compatible SQL without transaction control. On failure correct the pending bundle and retry. A shorter or divergent journal is rejected before modifying user data. Ship a compatible bundle to recover. With OTA updates, pin the same schema version across all rollback targets and ship journal changes with a new native runtime.
