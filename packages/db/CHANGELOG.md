# @flyck/db

## 0.0.1-alpha.1

### Patch Changes

- 9750882: Keep Android background work alive across Activity teardown on the patched runtime, and test foreground notification decisions through `@flyck/notifications/testing`.

  Pass `{ idempotencyKey }` to `outbox.enqueue` to coalesce matching pending writes across restarts. Send `context.meta.offlineMutationId` to a server that deduplicates retries after a lost acknowledgement.

- a981d1a: Preserve callback receivers, share the clipboard listener across mounted readers, and isolate widget and feature flag subscriber errors. Distinguish absent drawer parameters from literal strings and validate release names before generating artifacts.
- 760b321: Array-mode queries (used by drizzle) now read all rows with the Turso SDK's single bulk call and map them to arrays by column order, instead of awaiting a step and a native call per column for every row. Queries with duplicate column names still step row by row so no column is lost.
- 61f72ec: Turso collection writes re-read only the written table's collections; pulls still refresh every collection.
- 3ccbd69: `createOutbox` reports a mutation's final failure through a new `onError` option (console.error by default) instead of swallowing it.
- 56610a8: A failed database startup is no longer cached; the next load retries it.
- a31f164: Sync: the root's policy now replaces the temporary one from an earlier headless `syncDatabase`, overlapping headless syncs no longer dispose each other's controller, and failed pushes are retried with backoff and reported once per failure streak.
- de44f72: When a sync URL is given but the Turso SDK has no `setHttpImpl`, the database reports it on `syncStatus.error`, including in production builds.
- 9581e19: Using the outer database inside a `transaction` callback now rejects with a clear error instead of hanging.
- 95894f0: Use browser DevTools in development to mock fetch responses, replay eligible GET requests, preview open SQLite tables and inspect accessibility findings with suggested fixes. Closing the last panel releases the temporary inspectors.
- a981d1a: Restore valid offline writes in a single batch, reuse unchanged entries during live saves and preserve concurrent Query clients’ pending writes in shared storage. Outbox error handlers now receive terminal failures after a restart.
- Updated dependencies [bc4f34f]
- Updated dependencies [c1ed34a]
- Updated dependencies [9750882]
- Updated dependencies [421ac2d]
- Updated dependencies [a981d1a]
- Updated dependencies [fcf07d1]
- Updated dependencies [fd53a59]
- Updated dependencies [9a5f0bc]
- Updated dependencies [82c43f1]
- Updated dependencies [8205d83]
- Updated dependencies [0bb88f4]
- Updated dependencies [279b1fb]
- Updated dependencies [cc30e0e]
- Updated dependencies [8ae65e6]
- Updated dependencies [8fe78ad]
- Updated dependencies [e0c2269]
- Updated dependencies [a981d1a]
- Updated dependencies [93c021f]
- Updated dependencies [d3faf06]
- Updated dependencies [27bb1f4]
- Updated dependencies [fca3ae1]
- Updated dependencies [f5ef71d]
- Updated dependencies [19a5b1e]
- Updated dependencies [f9abbd7]
- Updated dependencies [73d079d]
- Updated dependencies [ea1ddc4]
- Updated dependencies [ccb84fe]
- Updated dependencies [16c8317]
- Updated dependencies [0bd5c4e]
- Updated dependencies [40aa498]
- Updated dependencies [c30a58f]
- Updated dependencies [a981d1a]
- Updated dependencies [8f5242d]
- Updated dependencies [e6c2c64]
- Updated dependencies [cd72b0c]
- Updated dependencies [c03b5b8]
- Updated dependencies [2ec6af8]
- Updated dependencies [c3d7879]
- Updated dependencies [84b9c2a]
- Updated dependencies [8b4d3c1]
- Updated dependencies [0e4bdd4]
- Updated dependencies [ce8fee0]
- Updated dependencies [14e5d2d]
- Updated dependencies [71980e6]
- Updated dependencies [4984930]
- Updated dependencies [db821eb]
- Updated dependencies [e7c29a4]
- Updated dependencies [ab720d2]
- Updated dependencies [20bd523]
  - flyck@0.0.1-alpha.1

## 0.0.1-alpha.0

### Patch Changes

- Updated dependencies
  - flyck@0.0.1-alpha.0
