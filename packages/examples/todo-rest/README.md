# Todos example

A todo app for apps with no local database, built on nitro-router's public exports. It looks like Reminders on iOS and Google Tasks on Android. Todos come from a plain REST server through a TanStack Query collection, and a second list, Shopping, is kept on the device and sent to the same server through an outbox.

## Run it

```sh
# From the repository root: install, and build nitro-router, which native bundles read from apps/router/dist.
bun install
bun run build

# The development REST server, in memory, no authentication.
cd packages/examples/todo-rest
bun run server                      # http://localhost:8793

bunx nitro-ui prepare
bun run ios -- --device <simulator UDID>
bun run android -- --device emulator-5554   # add --abi arm64-v8a on Apple silicon emulators
```

On the Android emulator forward the server's port first: `adb reverse tcp:8793 tcp:8793`.

## What it shows

| Feature                                                                                          | Where                                                        |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| A TanStack Query collection over REST, with a paused, persisted mutation for each offline change | `src/todos.ts`                                               |
| `useSyncStatus` and `useNetwork` behind one quiet line under the list                            | `src/sync.ts`, `src/components.tsx`                          |
| A local MMKV collection whose handlers enqueue to nitro-router's outbox                          | `src/shopping.ts`                                            |
| One list screen for both lists: native rows, add row (iOS) or button and sheet (Android)         | `src/TodoList.tsx`, `src/TodoRow.*.tsx`, `src/AddTodo.*.tsx` |
| Delete with Undo, by swipe or press and hold                                                     | `src/undo.ts`                                                |
| A development server with idempotent writes and a log of what it received                        | `server/index.ts`                                            |

## The two lists

**Todos** has no local copy of its own. Query fetches the list, and a collection holds the rows. Adding, completing or deleting a todo calls a collection handler, which queues a Query mutation. While online it is sent at once. While offline nitro-router pauses it, keeps it in MMKV across an app kill, and sends the queue in order, with backoff, when the network returns. Until the server confirms a change, its row shows a small cloud-slash glyph. `useSyncStatus` reports the queue as `pending`, and `failed` once a change has given up.

**Shopping** (the cart in the bar) is local first. Its collection is stored in MMKV, so the list is always there and edits show at once. The collection handlers hand each change to `createOutbox`, which sends it to the same server, in order, once online. The two lists differ only in where the rows come from; the screen, rows and status line are shared.

Both send the offline mutation id as an `idempotency-key` header, and the server treats a repeated create as already stored.

## The status line

Sync state is quiet, as in Reminders: nothing while everything is in sync; "Offline" or "Offline · 2 changes waiting" with the network down; a spinner and "Syncing…" while the queue is sent; and a tappable "Couldn’t sync 1 change. Tap to retry." in the error colour when changes gave up.

## Trying it

```sh
curl localhost:8793/dev/log                       # every write the server received, in order
curl -X POST localhost:8793/dev/fail?count=20     # answer the next 20 writes with 503, to see a failed sync
curl -X POST localhost:8793/dev/reset             # back to the seed todos
```

Turn the simulator's or emulator's network off, add a few todos, then turn it back on and watch the log.

## Known limits

- The REST list is not cached across launches: opened offline for the first time it is empty until the network returns. Changes queued before the app was killed still show.
- Framework gaps this example runs into, left as they are:
  - `ListItem` has no leading slot, icon colour, or dimmed and struck-through title, so a finished todo's whole row is dimmed.
  - `ListItem` cannot host a field, so the iOS add row is a bare field aligned by hand and has no circle.
  - `TextField` has no typed `ref` or `autoFocus`. On Android the sheet's field takes focus but the emulator shows no soft keyboard.
  - Views take no accessibility label or state, so a todo row is announced as a button without its checked state.
  - Android rows have no swipe actions, and a long press does not open the row menu yet, so Android has no way to delete a todo.
  - A todo change that the server refused while online is not part of `useSyncStatus`, so the app counts those itself in `src/sync.ts`.

## Tests

- `bun run test` runs the CPU tests: the dev server and the list logic.
- `bunx nitro-ui test --platform ios|android --device <id>` runs `__tests__/todo.harness.tsx` on a device. Start `bun run server` first (and `adb reverse` on Android).
