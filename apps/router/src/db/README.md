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

The database module default-exports a Turso database, a Drizzle database, or a promise for either. It must not import the app router. The plugin bundles Drizzle 1.0's timestamped directories containing `migration.sql`; legacy journal directories must first be upgraded with `drizzle-kit up`. Set `routerEntry` if the app uses a path other than `src/router.tsx`.

The virtual module registers migrations before the router module evaluates. The root's beforeLoad waits for them before any loader; the existing first-load splash latch remains pending. Failure rolls back the current migration, includes its name in the error and reaches the root's error component. Successful migrations are recorded by name and SHA-256; changing applied SQL fails explicitly. This journal is separate from Drizzle's CLI migrator journal; use the bundled runner consistently for the app database.
