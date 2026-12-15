# Local data

Install `@flyck/db` directly in the app, alongside `flyck`.

```ts
import { turso, drizzle } from "@flyck/db";
const database = await turso({ path: "notes.db" });
const db = drizzle(database);
```

The database works without a URL, sync policy or network. Drizzle is pinned to 1.0.0-rc.6. Its Turso session is used directly because the Node-facing `drizzle` constructor imports a Node native addon. The compatibility client supplies `transactionAsync` and positional statements, which the React Native SDK omits. Positional reads use the pinned SDK's internal IO/statement bridge, retaining duplicate column names in joins. Prepared queries finalize each native statement after execution. JIT mapping is disabled for Hermes.

The SDK exposes INTEGER values as JavaScript numbers; unsafe integers cannot be recovered as bigint. Typed mapped queries reject integers outside the safe range instead of silently accepting precision loss. Use blob bigint codecs for larger values. Use the Drizzle and persistence wrappers for all operations sharing a connection so their transaction lock can serialize work.

## Startup migrations

Run `drizzle-kit generate` during development. Add a second app.json bundler plugin:

```json
["@flyck/db/plugin", { "database": "src/database.ts", "migrations": "drizzle" }]
```

The database module default-exports a Turso database, a Drizzle database, or a promise for either. It must not import the app router. The plugin bundles Drizzle 1.0's timestamped directories containing `migration.sql`; legacy journal directories must first be upgraded with `drizzle-kit up`. Set `routerEntry` (and `srcDirectory`) to the same values as `flyck/plugin` if the app uses a path other than `src/router.tsx`; like there, `routerEntry` is relative to `srcDirectory`.

The virtual module registers migrations before the router module evaluates. The root's beforeLoad waits for them before any loader; the existing first-load splash latch remains pending. Failure rolls back all migrations pending at startup, includes its name in the error and reaches the root's error component. Successful migrations are recorded by name and SHA-256; changing applied SQL fails explicitly. This journal is separate from Drizzle's CLI migrator journal; use the bundled runner consistently for the app database.

## Reactive collections

`createTursoPersistence({ database })` supplies TanStack DB's official SQLite
persistence adapter. Pass it to the exported `persistedCollectionOptions` and
then `createCollection`. Local-only schema mismatches fail rather than discard
local data; collections with an authoritative sync source use the upstream
reset policy. Transaction callbacks must use their supplied driver.

`tursoCollectionOptions({ db: drizzle(database), table, getKey })` reads and
writes the Drizzle table, which must have a primary key. Local collection writes
refresh every collection on that connection. Successful explicit `pull()` calls
also refresh them before returning; no pull is scheduled automatically. Direct
SQL/Drizzle writes outside collection handlers need a subsequent explicit pull
or collection reload to publish their changes.

`mmkvCollectionOptions({ id, schema, getKey? })` uses nitro-mmkv 0.3.0 through
TanStack's supported custom `StorageApi`; the default key is the row's `id`.
Add `nitro-mmkv` directly to the app so Nitro UI discovers its native module.
One storage wrapper per ID preserves TanStack's same-process notifications.
The CPU tests cover recreation; process-kill durability requires the device
checks in `packages/examples/chat-bench/__tests__/lab/database.harness.tsx` plus the manual restart scenario.

## Optional sync

A local-only database makes no network requests. Adding a `sync` policy to the
root route opts into scheduling for a database opened with a sync URL:

```ts
sync: {
  db: database,
  pull: { onForeground: true, onReconnect: true, every: 60_000 },
  push: { debounce: 500 },
}
```

Collection writes mark changes automatically. After direct SQL or Drizzle writes,
call `databaseChanged(database)` (exported from `@flyck/db`).
`createSync(policy)` offers the same controller outside a router; dispose it when
its owner stops. Routers share a controller for the same database object across
windows. The first policy for that object owns its scheduling configuration.
`useSyncStatus` (from `flyck/state` or `@flyck/db`) combines pending
and failed mutations with database changes, active `pushing`/`pulling`, and
`lastSyncedAt`. Pending database counts represent reported write batches, not rows
or the SDK's change log. The counter survives restart in the existing durable
store. A crash between committing SQL and reporting a change can miss a counter;
it does not remove Turso's local data or its own sync log.

`syncDatabase(database, { signal })` pushes then pulls for a `defineTask` or silent
push handler. An SDK operation cannot be cancelled in flight; the signal is
checked before, between and after operations. A failed push keeps pending data,
invokes `onPushError`, or shows a default error toast using the root toast defaults.
The optional telemetry plugin records push/pull duration and failure as trace
spans without copying SQL, values, paths, URLs or error messages.

Cloud conflict resolution remains **unverified**. Local mocks assume push resolves
only after acknowledgment and pull resolves after applying changes. A rejected
push leaves reported changes pending, a push acknowledges only the batches known
when it started, and a failed push prevents `syncDatabase` from pulling. No merge,
last-writer-wins or cross-client convergence guarantee is made by this layer.
No real Turso Cloud was used for these checks. Opening the SDK with a URL may
bootstrap from its server; local-only guarantees require opening without a URL.

## Custom API outbox

Use a QueryClient shared with the router. Register every handler at app startup,
before restoration. This adapter uses the **existing paused-mutation queue** and
its durable storage, global ordering scope, five retries with exponential backoff,
and `context.meta.offlineMutationId`. It stores online sends until acknowledged,
too. Servers must deduplicate that ID because a kill can repeat a delivered write.

```ts
import { createOutbox, mmkvMutationStorage } from "@flyck/db";
import { setMutationStorage } from "flyck/state";

// Optional: moves the shared queue to MMKV, rather than creating another queue.
// Configure once before constructing a router or an outbox.
setMutationStorage(mmkvMutationStorage());
const outbox = createOutbox({
  queryClient,
  handlers: {
    insert: async (note: { id: string; title: string }, context) => {
      const token = await auth.getToken();
      await api.insert(note, { token, idempotencyKey: context.meta?.offlineMutationId });
    },
  },
});
// In a collection's onInsert, after its local write:
for (const mutation of transaction.mutations) {
  await outbox.enqueue("insert", mutation.modified, { idempotencyKey: `insert:${mutation.modified.id}` });
}
```

Choose one key per logical operation, unique across the shared storage adapter.
Matching pending submissions coalesce. Reusing a key with a different handler,
outbox or payload, or after a retained failure, rejects the enqueue. Omit the key
for independent writes. After acknowledgement the client forgets the key.
Store the result atomically with the server change, scoped to the authenticated
account and operation. Return that success on replay and reject changed input.

`enqueue` accepts JSON data and resolves after submitting it to the shared cache;
it does not wait for network delivery. Storage failures follow the existing
queue's logging behavior. Register keyed mutation defaults for other queued
mutations before restoration as well. Give distinct APIs distinct outbox IDs.
Do not persist credentials in payloads: obtain a fresh token in the handler.
An app without a router must connect Query's onlineManager to its network monitor.
Terminal failures remain durable and count as failed; they do not retry on restart.
Dispose the outbox when its owner stops. Dispose does not cancel an in-flight send.
