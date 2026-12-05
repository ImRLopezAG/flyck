# Local data

Install `@nitro-router/turso` directly in the app, alongside `nitro-router`. Import the optional API from `nitro-router/db`:

```ts
import { turso, drizzle } from "nitro-router/db";
const database = await turso({ path: "notes.db" });
const db = drizzle(database);
```

The database works without a URL, sync policy or network. Drizzle is pinned to 1.0.0-rc.6. Its Turso session is used directly because the Node-facing `drizzle` constructor imports a Node native addon. The compatibility client supplies `transactionAsync` and positional statements, which the React Native SDK omits. Positional reads use the pinned SDK's internal IO/statement bridge, retaining duplicate column names in joins. Prepared queries finalize each native statement after execution. JIT mapping is disabled for Hermes.

The SDK exposes INTEGER values as JavaScript numbers; unsafe integers cannot be recovered as bigint. Typed mapped queries reject integers outside the safe range instead of silently accepting precision loss. Use blob bigint codecs for larger values. Use the Drizzle and persistence wrappers for all operations sharing a connection so their transaction lock can serialize work.

## Startup migrations

Run `drizzle-kit generate` during development. Add a second app.json bundler plugin:

```json
["nitro-router/plugin/db", { "database": "src/database.ts", "migrations": "drizzle" }]
```

The database module default-exports a Turso database, a Drizzle database, or a promise for either. It must not import the app router. The plugin bundles Drizzle 1.0's timestamped directories containing `migration.sql`; legacy journal directories must first be upgraded with `drizzle-kit up`. Set `routerEntry` (and `generatedRouteTree`) to the same values as `nitro-router/plugin` if the app uses a path other than `src/router.tsx`; like there, `routerEntry` is relative to the generated route tree.

The virtual module registers migrations before the router module evaluates. The root's beforeLoad waits for them before any loader; the existing first-load splash latch remains pending. Failure rolls back the current migration, includes its name in the error and reaches the root's error component. Successful migrations are recorded by name and SHA-256; changing applied SQL fails explicitly. This journal is separate from Drizzle's CLI migrator journal; use the bundled runner consistently for the app database.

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
checks in `sync-lab/__tests__/database.harness.tsx` plus the manual restart scenario.
