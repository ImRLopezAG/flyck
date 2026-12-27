# @flyck/tasks

## 0.0.1-alpha.1

### Patch Changes

- 9750882: Keep Android background work alive across Activity teardown on the patched runtime, and test foreground notification decisions through `@flyck/notifications/testing`.

  Pass `{ idempotencyKey }` to `outbox.enqueue` to coalesce matching pending writes across restarts. Send `context.meta.offlineMutationId` to a server that deduplicates retries after a lost acknowledgement.

- 8b4d3c1: Keep cancelled offline writes cancelled after cache removal, honour video splash minimum durations, and restore fetch profiling correctly across targets. Contain toast and transfer listener errors, deliver incoming shares to every subscription, and let duplicate search indexing callers observe the same write result. Allow extension options with prototype names and clarify worker serialization errors.

  Search indexing uses the last entry for each URL in a batch.

- 0e4bdd4: Native listeners no longer outlive the JavaScript runtime that registered them. After a reload in development or a runtime restart, the app state, incoming URL, accessibility, network, screen capture, foreground notification, response, push token, Live Activity, transfer, background task, silent push, incoming share, connectivity, location and clipboard listeners used to keep calling the closed runtime, which logged "the underlying `Dispatcher` has already been destroyed" for each event. Purchases also kept requerying Play every 30 seconds for each closed runtime. Each listener is now removed when its runtime closes: through Nitro UI's runtime resources on Android (`RuntimeListeners`), and when the runtime releases the Hybrid object on iOS.
- 86ad5fe: On Android `finishInBackground` no longer enqueues expedited WorkManager work while the app is in the foreground; it is enqueued only if the app is backgrounded before the work ends.
- 8b20211: On Android a cancelled transfer, or one replaced by starting the same id again, reports no result and never overwrites the destination file, so only the new transfer reports. `transfers.cancel` documents this.
- e40ba11: On iOS, `finishInBackground` ends its background task once, even when the deadline arrives before the work completes.
- aeeab42: On iOS, a background task's request is submitted again only when its schedule changed or none is pending, so launches no longer push a long-interval task's next run back each time.
- e0c2269: Tasks can live beside the feature that owns them, as `*.task.ts` files anywhere under the routes folder, with the id taken from the file name. `src/tasks/` keeps working, and ids must be unique across both places. While the dev server runs, an empty `*.task.ts` is filled with a `defineTask` template, and the build fails when a task file imports a route or the router.
- e7e8edd: On iOS, starting a transfer again with the same id no longer reports the cancelled earlier run as a failure.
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
