---
title: Chat-bench reference app layout - Plan
type: refactor
date: 2026-12-12
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Chat-bench reference app layout - Plan

## Goal Capsule

- **Objective:** a reader of chat-bench finds each piece of code where the project owner's reference layout says it lives, and the app behaves exactly as before: the same screens, routes, URLs, deep links and typed `to` paths.
- **Means:** move files into `src/app/` (routes plus `modules/`), `src/components/` and `src/lib/`, rename `routes/` to `app/`, and point plugin options at the new paths (KTD1–KTD7).
- **Authority:** the settled decisions in KTD1–KTD5 outrank anything else in this plan; the placement table (KTD6) decides individual files; an executor may move a file to a different home only when the import graph proves the table wrong, and records why.
- **Stop conditions:** stop if the regenerated route tree's route ids or full paths differ from the baseline, or if a plugin option cannot point at a moved entry.
- **Execution profile:** one PR on `refactor/chat-bench-structure`, base `integration/round-3`. No server code exists, so no `src/server/`.
- **Who finishes:** the implementing agent moves, verifies, and opens the PR; merging stays with the owner.

---

## Product Contract

### Summary

Restructure `packages/examples/chat-bench/src` into the reference layout with `git mv`, updating imports, `app.json` options, tests, scripts and docs that name the moved paths. No logic changes.

### Problem Frame

chat-bench's `src/app/` holds app state and services, which collides with the owner's convention that `src/app/` is the routes folder. Route-owned code (`src/chat/`, settings helpers, the chat FAB) sits in flat shared folders, so nothing says which route owns it. The example is the reference app other apps copy, so its layout should model the convention.

### Requirements

**Layout**

- R1. `src/app/` is the routes folder, with `app/modules/` for root-owned code and `app/<route-or-group>/modules/` for route-owned code.
- R2. `src/components/` holds reusable UI used by unrelated routes; `src/lib/` holds app-wide non-UI state, services and third-party setup.
- R3. No file is left in the old `src/chat/` folder or as state/services under the routes folder outside a `modules/` folder.

**Behaviour preservation**

- R4. The regenerated route tree has the same route ids and full paths as before.
- R5. Every plugin-discovered entry (theme, flags, env schema, Tailwind CSS, i18n catalogs, router entry, app entry) still resolves.
- R6. Typecheck, unit tests, lint, format check, docs build and the iOS dev smoke run pass.

**References**

- R7. `__tests__/`, `test/`, `scripts/`, `README.md`, `FEATURES.md` and docs pages that name chat-bench's own source paths name the new ones.

### Key Decisions

- **Reference layout and ownership rules as given by the owner** — Governs R1, R2, R3. (session-settled: user-directed — chosen over keeping `routes/` plus a `src/app/` state folder: the owner's reference layout.)
- **Behaviour-preserving restructure only** — Governs R4, R5, R6. (session-settled: user-directed — chosen over refactoring while moving: the same routes and URLs are the proof.)

### Scope Boundaries

- No logic, styling or copy changes; edits are import specifiers, `app.json` options and path mentions in prose.
- Route files keep their names and relative positions; flat routes such as `story.$id.tsx` are not converted to folders.
- Framework docs that describe flyck's default `src/routes` convention for any app stay as they are; only chat-bench-specific mentions change.
- `*.widget.tsx` / `*.task.ts` suffix discovery is not used (another branch). chat-bench has no tasks folder, so `tasksDirectory` stays unset.
- Considered and not built: a lint rule enforcing the ownership rules. Nothing in the request asks for it, and a regression would show in review; revisit if the layout drifts.

#### Deferred to Follow-Up Work

- Moving `SendStatus` out of the chat engine so `lib/persist.ts` stops importing a type from `app/modules/chat/` (see KTD5).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Routes folder is `app` with modules ignored.** flyck/plugin gets `"routesDirectory": "app"` and `"routeFileIgnorePattern": "(^|/)(modules|__tests__)(/|$)"`. `routeFileIgnorePattern` is matched against paths relative to `routesDirectory` (`packages/flyck/src/plugin/conventions.ts`), and `flyck doctor` warns if an ignored file defines a route. (session-settled: user-directed — chosen over the default `routes` folder: the owner's reference layout.)
- KTD2. **Entry files move to `lib/` with options pointing at them.** `theme.ts`, `flags.ts`, `env.ts`, `global.css` and `locales/` move to `src/lib/`. Options: flyck/plugin `"themeEntry": "lib/theme.ts"`, `"flagsEntry": "lib/flags.ts"`; `@flyck/env/plugin` `{ "schema": "lib/env.ts" }`; `@flyck/style/plugin/tailwind` `"css": "lib/global.css"`; `@flyck/i18n/plugin` `"catalogsDir": "lib/locales"`. All resolve from `srcDirectory` (`apps/docs/content/docs/(framework)/guides/configuration.mdx`). Tailwind's scanner roots at the app root, not the CSS file's folder (`packages/style/src/tailwind/plugin.ts`), so moving the CSS does not change which classes are found. `database.ts` and `purchases.ts` move to `lib/` with no option: `@flyck/db/plugin` is listed without options and the app imports `database.ts` itself; `@flyck/purchases/plugin` takes no options. (session-settled: user-directed — chosen over leaving entries at `src/` root: lib holds third-party setup.)
- KTD3. **`index.tsx`, `router.tsx`, `routeTree.gen.ts`, `routeTree.prelude.gen.ts` and `generated/` stay at `src/` root.** flyck expects the router and entry there by default, the route tree is generated beside them, and `src/generated/messages.ts` is postinstall output that `.gitignore` and `scripts/generate-messages.ts` name; moving it would churn install tooling for no layout gain.
- KTD4. **Tiebreak between `lib/` and `app/modules/`.** A non-UI file imported only by route files and root-owned modules goes to `app/modules/` (or the owning route's `modules/`). A file that `lib/` code, `router.tsx`, or a plugin entry needs, or that sets up a third-party service, goes to `lib/`. This keeps `lib/` free of imports from `app/`, with the one exception in KTD5.
- KTD5. **The conversation engine lives in `app/modules/chat/`.** `conversation.ts` is used by `_tabs/chats/$chatId`, `share-to`, `attach.$chatId` and root's `incomingMessages`, so its nearest common parent is the root. The send pipeline (`outbox`, `mockServer`, `uploads`, `review`) joins it because it imports the engine's `wallNow` and is used only by the conversation and `router.tsx` (which reads `queryClient` from `outbox`). `lib/persist.ts` keeps a type-only import of `SendStatus` from `app/modules/chat/engine.ts`; moving the type is a code change outside this restructure.
- KTD6. **Placement table.** Each former file goes where the table in the Appendix says, decided by the reverse import graph in KTD4/KTD5.
- KTD7. **`git mv` for every move** so history follows the files and the diff reads as renames.

### High-Level Technical Design

```mermaid
flowchart TB
  entry[src/index.tsx + router.tsx] --> app
  subgraph app[src/app routes]
    root[__root.tsx] --> rootmods[app/modules: RootEffects, guard, chat/ engine + send pipeline, updates, time...]
    tabs[_tabs/*] --> tabmods[_tabs/modules: tabIcon]
    chats[_tabs/chats/*] --> chatmods[_tabs/chats/modules: ConversationScreen, rows, composer...]
    lists[_tabs/chats/_lists/*] --> listmods[_lists/modules: NewChatFab]
    settings[settings/*] --> setmods[settings/modules: settingsPages, units]
  end
  app --> components[src/components: ui.tsx]
  app --> lib[src/lib: store, preferences, persist, session, telemetry, theme, flags, env, database, purchases, global.css, locales]
  components --> lib
  chatmods --> rootmods
  rootmods --> lib
  lib -. type only SendStatus .-> rootmods
```

### Output Structure

```text
src/
  index.tsx  router.tsx  routeTree.gen.ts  routeTree.prelude.gen.ts  generated/
  app/
    __root.tsx  _tabs.tsx  index.tsx  accounts.tsx  ... (route files unchanged)
    modules/            RootEffects, account, guard, incoming, incomingMessages, runtime, search, storyPlayer, time, updates, chat/
    _tabs/modules/      tabIcon
    _tabs/chats/modules/         ConversationScreen, RichTextView, bindStats, composer, rows, sharePhoto, theme
    _tabs/chats/_lists/modules/  NewChatFab(.android)
    settings/modules/   settingsPages, units
  components/  ui.tsx
  lib/         assets, database, directory, env, flags, global.css, locales/, persist, persistRules, preferences, profile, purchases, session, signIn, store, telemetry, theme
```

### Assumptions

- The route tree generator (`scripts/generate-example-trees.ts`) reads the flyck/plugin options from `app.json`, so `bun run typecheck` regenerates the tree from `src/app`.
- A dev server from another worktree may hold the default bundler port; the smoke run uses its own port or confirms the port is free (`docs/solutions/developer-experience/stale-dev-server-keeps-old-router-plugin.md`).

---

## Implementation Units

### U1. Move routes and rehome state, services and chat code

**Goal:** the new tree exists with every import resolving.

**Requirements:** R1, R2, R3; KTD1, KTD4, KTD5, KTD6, KTD7.

**Dependencies:** none.

**Files:** every file under `packages/examples/chat-bench/src/` except `index.tsx`, `router.tsx` (import edit only), the generated files and `generated/`.

**Approach:**
1. Free the `app` name first: `git mv src/app` to a temporary folder (for example `src/_old-app`), then `git mv src/routes src/app`; `git mv` cannot rename onto an existing folder.
2. Move each file from the temporary folder and `src/chat/` to its home in the Appendix table, then delete the empty temporary and `chat` folders.
3. Rewrite relative import specifiers in moved files and their importers; keep `.ios`/`.android` variants beside their base file.
4. Update `router.tsx`'s `outbox` import.

**Patterns to follow:** existing relative-import style (no `@/` alias is used in src today).

**Test scenarios:** Test expectation: none -- pure moves; U3's typecheck and route-id diff prove it.

**Verification:** `tsc --noEmit` resolves every import; no file remains in `src/chat/` or `src/routes/`.

### U2. Point plugin options at the new paths

**Goal:** every plugin finds its entry in the new layout.

**Requirements:** R5; KTD1, KTD2.

**Dependencies:** U1.

**Files:** `packages/examples/chat-bench/app.json`; moves of `src/theme.ts`, `src/flags.ts`, `src/env.ts`, `src/database.ts`, `src/purchases.ts`, `src/global.css`, `src/locales/` into `src/lib/`.

**Approach:** add the KTD1 and KTD2 options to their plugin entries; leave every other option unchanged.

**Test scenarios:**
- The regenerated `routeTree.gen.ts` imports theme and flags from `lib/`.
- A device run shows the app in Spanish after Settings › Language switches, proving the catalogs load from `lib/locales`.
- Tailwind classes in route files (for example the accent colours) still render, proving the CSS entry and scan root.

**Verification:** route tree regenerates without option errors; the env-backed Settings › Help screen shows its configuration on device.

### U3. Update tests, scripts and docs

**Goal:** nothing names a stale chat-bench path.

**Requirements:** R7.

**Dependencies:** U1, U2.

**Files:** `packages/examples/chat-bench/__tests__/**`, `test/*.test.ts`, `README.md`, `FEATURES.md`, `apps/docs/content/docs/(framework)/examples/chat-bench.mdx`, and any other chat-bench-specific mention found by search.

**Approach:** search for the old prefixes (`src/app/`, `src/chat/`, `src/routes/`, `src/flags`, `src/env`, `src/theme`, `src/database`, `src/purchases`, `src/global.css`, `src/locales`) inside chat-bench and in docs lines that name chat-bench; update each to its new path. Docs `<include>` paths point at `__tests__/ui-gallery`, which does not move.

**Test scenarios:**
- `bun test test` passes with the new import paths (engine, richText, persist, signIn, stores suites).
- `bun run --cwd apps/docs build` succeeds.

**Verification:** a search for the old prefixes in chat-bench and its docs mentions finds nothing except generic framework-convention text.

### U4. Prove behaviour is unchanged

**Goal:** evidence that routes and runtime behaviour match the baseline.

**Requirements:** R4, R6.

**Dependencies:** U1–U3.

**Files:** none changed.

**Approach:**
1. Regenerate the tree and diff its `FileRoutesById` keys and full/`to` paths against the baseline captured before the move.
2. Run the Verification Contract gates.
3. Smoke-test on a dedicated iOS simulator in development: launch, open a chat, open a settings page, open a deep link.

**Execution note:** smoke-first; the device run is the behavioural proof.

**Test scenarios:**
- Route ids before and after are identical (36 ids).
- Opening `chatbench://` deep link to a chat lands on that conversation.
- Settings › a page opens and shows its controls.

**Verification:** all gates pass; diffs are empty.

---

## Verification Contract

| Gate | Command (from repo root unless noted) |
|---|---|
| Typecheck (regenerates routes) | `bun run --cwd packages/examples/chat-bench typecheck` |
| Unit tests | `bun run --cwd packages/examples/chat-bench test` |
| Lint | `bun run generate:examples` then `vp lint .` |
| Format | `bun run format:check` |
| Docs build | `bun run --cwd apps/docs build` |
| Route ids | diff of `FileRoutesById` keys and full/`to` paths, before vs after |
| Device | iOS dev smoke on a dedicated simulator via the T3 device tools |

---

## Definition of Done

- All Verification Contract gates pass and the route-id and path diffs are empty.
- `src/` holds only `app/`, `components/`, `lib/`, the entry/router files and generated output.
- No stray files or abandoned-attempt code remain in the diff.
- The PR against `integration/round-3` records the placement table, option changes, route-id comparison, smoke results and the KTD5 exception.

---

## Appendix

### Placement table (KTD6)

| Former path | New path | Why |
|---|---|---|
| `src/routes/**` | `src/app/**` | KTD1 |
| `app/NewChatFab(.android).tsx` | `app/_tabs/chats/_lists/modules/` | only `_lists/index.tsx` uses it |
| `app/RootEffects.tsx` | `app/modules/` | only `__root` |
| `app/account.ts` | `app/modules/` | RootEffects and `settings/$page` only (KTD4) |
| `app/directory.ts` | `lib/` | used by lib, components and many routes |
| `app/guard.ts` | `app/modules/` | route guards across routes (KTD4) |
| `app/incoming.ts` | `app/modules/` | `__root` and `share-to` |
| `app/incomingMessages.ts` | `app/modules/` | only RootEffects |
| `app/mockServer.ts` | `app/modules/chat/` | only `outbox` (KTD5) |
| `app/outbox.ts` | `app/modules/chat/` | KTD5 |
| `app/persist.ts`, `persistRules.ts` | `lib/` | used by `lib/session` and many routes |
| `app/preferences.ts`, `profile.ts`, `store.ts` | `lib/` | app-wide state used by lib |
| `app/review.ts` | `app/modules/chat/` | only `conversation` |
| `app/runtime.ts` | `app/modules/` | only RootEffects |
| `app/search.ts` | `app/modules/` | only RootEffects |
| `app/session.ts`, `signIn.ts` | `lib/` | auth setup; `account` and routes use it |
| `app/settingsPages.ts`, `units.ts` | `app/settings/modules/` | only settings routes |
| `app/storyPlayer.ts` | `app/modules/` | flat root route `story.$id` |
| `app/telemetry.ts` | `lib/` | third-party setup |
| `app/time.ts` | `app/modules/` | routes only (KTD4) |
| `app/ui.tsx` | `components/` | shared UI across unrelated routes |
| `app/updates.ts` | `app/modules/` | updates tab and `story.$id` |
| `app/uploads.ts` | `app/modules/chat/` | only `conversation` |
| `chat/conversation.ts`, `engine.ts`, `controller.ts`, `format.ts`, `metrics.ts`, `richText.ts`, `pickMedia.ts` | `app/modules/chat/` | shared by `$chatId`, `share-to`, `attach`, root modules (KTD5) |
| `chat/ConversationScreen.tsx`, `rows.tsx`, `RichTextView.tsx`, `theme.ts`, `bindStats.ts`, `composer.ts`, `sharePhoto.ts` | `app/_tabs/chats/modules/` | only the conversation screen |
| `chat/tabIcon.ts` | `app/_tabs/modules/` | the five tab layouts |
| `chat/assets.ts` | `lib/` | `lib/directory` and the chat both use it |
| `theme.ts`, `flags.ts`, `env.ts`, `database.ts`, `purchases.ts`, `global.css`, `locales/` | `lib/` | KTD2 |
