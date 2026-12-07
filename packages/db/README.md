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

## Publication limitation

The current sync transport **depends on the workspace's third-party patch**
`patches/@tursodatabase%2Fsync-react-native@0.8.4.patch`. It adds `setHttpImpl` to
Turso's IO processor (TypeScript, ESM, CommonJS and declarations) and dispatches
HTTP through that injected function, falling back to runtime `fetch`. Flyck uses
it to bridge sync requests to Nitro Networking while preserving headers, request
bytes and fresh auth tokens, without changing global `fetch`.

That hook is absent from the stock 0.8.4 SDK. The patch is retained for workspace
examples; neither this package nor its CLI applies it to consumer apps. The packed
type check does not prove runtime compatibility with the unpatched SDK. Publishing
this implementation requires upstreaming or otherwise replacing that hook first,
because published Flyck packages must not rely on workspace patches.

The optional `nitro-mmkv` peer supplies MMKV collection and mutation storage;
`@tanstack/query-core` supplies the outbox's shared mutation queue. Import
`@flyck/db/register` explicitly in harnesses that skip the app's router entry.
