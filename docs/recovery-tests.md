# Recovery checks

Run the affected checks from the repository root after installing workspace dependencies. Use Node with `node:sqlite` and the macOS Swift toolchain for the Swift checks.

```sh
(cd packages/flyck && bun run test src/state/offline.test.tsx)
(cd packages/db && bun run test src/migrations.test.ts)
bash scripts/test-recovery-swift.sh
```

- **Offline writes.** The first request never responds. A fresh Query client restores the serialized mutation, encounters a 503 and succeeds after backoff. Every attempt carries the same `offlineMutationId`. A third client finds no work. Send this ID as an idempotency key and deduplicate on the server. The test checks the client contract using in-memory storage.
- **Migrations.** A temporary SQLite trigger rejects the last journal insert after data and schema changes. Closing the connection removes the fault. Reopening the file verifies batch rollback, successful retry and a subsequent no-op.
- **Transfers.** The Swift check leaves an uncommitted tail beyond a saved checkpoint. Reopening the partial download, appending the verified range and rejecting a stale retry must produce the exact destination bytes and clear the checkpoint.
- **Updates.** The Swift store reopens after missing health marks, refuses a failed update, recovers from safe mode and falls back to the healthy bundle when a staged file is truncated. Repeated health marks leave the journal stable.

The Swift command compiles just the production sources and test entry points into a temporary directory. These host checks leave Android parity, native offline storage, process termination, background scheduling, platform SQLite bindings and real bundle startup to main-only device validation. The macOS gate runs the Swift checks on pushes to main. They make no network requests.
