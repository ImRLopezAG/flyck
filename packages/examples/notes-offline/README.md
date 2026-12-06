# Notes example

An offline-first notes app built on nitro-router's public exports. Notes live in a local Turso database, read through Drizzle and TanStack DB. The whole app works in airplane mode, and optional sync is a second step you switch on in Settings.

## Run it

```sh
# From the repository root: install, and build nitro-router, which native bundles read from apps/router/dist.
bun install
bun run build

cd packages/examples/notes-offline
bunx nitro-ui prepare
bun run ios -- --device <simulator UDID>
bun run android -- --device emulator-5554   # add --abi arm64-v8a on Apple silicon emulators
```

The app needs no server for anything except the optional sync step.

## What it shows

| Feature                                                                                               | Where                                                        |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Local-only database: create, edit, delete and search with no network and no `sync` option on `__root` | `src/database.ts`, `src/notes.ts`, `src/routes/`             |
| Startup migrations bundled from `drizzle/` and applied under the splash                               | `nitro-router/plugin/db` in `app.json`, `drizzle/`           |
| A Drizzle table behind a TanStack DB collection, refreshed after local writes and pulls               | `src/schema.ts`, `src/notes.ts`                              |
| An MMKV collection for the sync switch, server address and pull cursor                                | `src/settings.ts`                                            |
| Header search bound to `?q=`, large title, compose button, swipe to delete, context menu, Undo toast  | `src/routes/index.tsx`, `src/NoteRow.*.tsx`                  |
| Android floating action button                                                                        | `src/ComposeButton.android.tsx`                              |
| An autosaving editor with the keyboard up on a new note                                               | `src/routes/notes/$id.tsx`                                   |
| Optional sync: debounced push, pull on reconnect, on foreground and every minute, `useSyncStatus`     | `src/sync.ts`, `src/transport.ts`, `src/routes/settings.tsx` |
| Background pull: a `defineTask` and a silent push handler that call `syncDatabase`                    | `src/tasks/sync.ts`, `src/silentPush.ts`                     |

## Local-first

With sync off, nothing in the app calls the network: no sync controller exists, and `push()` and `pull()` are never scheduled. Deleting a note marks it deleted (so Undo and sync can use the row) and the list hides it. A new note exists only once it has text, and a note emptied again is deleted.

On iOS, swipe a row or press and hold for Delete. On Android the row menu does not open from a long press yet (a framework gap), so Delete is in the editor's ⋮ menu. Both show an Undo toast. Row previews wrap to several lines until `ListItem` gets line limits.

## Optional sync, against a mock server

This example does not talk to Turso Cloud. Turso's sync engine speaks its own binary protocol to a Turso Cloud database, and its conflict behaviour is unverified here. Instead, `server/index.ts` is a small mock sync server that stands in for it:

```sh
bun run server        # http://localhost:8788, in memory, no authentication
```

On the Android emulator forward the port first: `adb reverse tcp:8788 tcp:8788`.

Turn on **Sync with Turso** in Settings. The app then replaces the database's `push()` and `pull()` with calls to the mock server (`src/transport.ts`) and schedules them with `createSync` from `nitro-router/db`:

- A local change marks its row `dirty`. A push sends dirty rows and clears the mark for rows unchanged since. A failed push leaves them dirty, and Settings and the line under the list say so in plain words.
- A pull asks for what changed since the saved cursor. The newer edit wins; a tie keeps the local row. Pulled rows refresh the list.
- With a real Turso Cloud database you would open it with `turso({ path, url, authToken })` and drop `installMockTransport`; the rest stays the same.

To act as another install, post an edit to the server: `curl -X POST localhost:8788/dev/edit -d '{"id":"<note id>","title":"Edited elsewhere"}'` (omit `id` to add a note). Then pull with **Sync Now**, bring the app to the foreground, or wait for the minute pull.

### Background pull and push-triggered sync

- The 15-minute task in `src/tasks/sync.ts` pulls and pushes while the app is closed.
- A silent push with `{ "notes": "sync" }` runs the same sync (`src/silentPush.ts`). Send one to a simulator with `xcrun simctl push <udid> com.example.notes push.json`, where `push.json` is `{"aps":{"content-available":1},"notes":"sync"}`. Real delivery needs APNs and FCM credentials.

Both do nothing while sync is off.

## Tests

- `bun run test` runs the CPU tests: the mock server and the note and date logic.
- `bunx nitro-ui test --platform ios|android --device <id>` runs `__tests__/notes.harness.tsx` on a device, against the real database. Start `bun run server` first (and `adb reverse` on Android).
