---
title: Chat-bench modules ownership - Plan
type: refactor
date: 2026-12-12
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Chat-bench modules ownership - Plan

## Goal Capsule

- **Objective:** someone reading chat-bench can tell which route owns a helper from where the file sits, and find it by kind under a lower-case name. The app behaves exactly as before, with the same routes, ids, URLs and deep links.
- **Means:** move each `modules/` file to the deepest route that the import graph says owns it, sort files into `hooks/`, `store/`, `components/` and `helpers/`, and rename them to kebab-case (KTD1–KTD5).
- **Authority:** the settled decisions (Key Decisions) outrank this plan. The placement table (KTD6) places individual files. An executor may change a placement only when a re-run of the ownership script proves the table wrong, and must record why.
- **Stop conditions:** stop if the regenerated route tree's route ids differ from the baseline, or if the ownership script reports a violation that cannot be fixed by moving the file.
- **Execution profile:** one PR on `refactor/chat-bench-modules`, base `integration/round-3`. Before opening it, merge the latest `origin/integration/round-3`.
- **Who finishes:** the implementing agent moves the files, verifies, and opens the PR. Merging stays with the owner.

---

## Product Contract

### Summary

Re-home chat-bench's `src/app/**/modules/**` files using a computed import graph, put them in kind folders, and rename them to kebab-case with `git mv`. Update every import and every path mention. Add a small ownership script that proves the placement. No logic changes.

### Problem Frame

PR #55 put `chat/*` and other helpers in `app/modules/` by judgment. Files that only one route uses, such as the conversation screen's rows, theme and composer, sit in a parent's folder. Nothing says what kind of file each one is, and the PascalCase and camelCase names don't match the rest of the repo. chat-bench is the reference app for the structuring guide, so a reader should be able to read ownership from the folder tree.

### Requirements

**Placement**

- R1. Each file under any `modules/` sits in the modules folder of the deepest route or route group whose subtree contains every route that reaches it. Reach means a chain of imports through non-route files, type-only imports included.
- R2. `src/app/modules/` holds only files reached by the root route (`__root.tsx`, its effects, and app-wide entries such as `router.tsx`), or files shared by unrelated top-level subtrees.
- R3. A `src/lib/` or `src/components/` file moves into a route's `modules/` only when every route that reaches it is inside one non-root subtree, and no plugin entry or app-wide entry reaches it.

**Shape**

- R4. Inside every `modules/`, files sit in `hooks/`, `store/`, `components/` or `helpers/`, and no empty kind folder exists.
- R5. Every file and folder name under `modules/` is lower-case kebab-case and keeps its `.ios`/`.android` suffix. Identifiers in code and route file names do not change.

**Behaviour preservation**

- R6. The regenerated route tree has the same route ids as before.
- R7. Typecheck, unit tests, lint, format check, the docs build, the tests of other packages that read chat-bench files, and an iOS development smoke run all pass.

**References and proof**

- R8. `__tests__/`, `test/`, `README.md`, `FEATURES.md` and the docs that name moved paths name the new ones.
- R9. A script in the PR lists each modules file with its importers and the reason for its level, and fails when a file sits anywhere other than its computed home.

### Key Decisions

- **Ownership comes from the import graph, including type-only imports, iterated until stable.** Governs R1, R2. (session-settled: user-directed — chosen over judgment-based placement like #55: #55's judgment calls put route-owned code at the root.)
- **Kind folders only: `hooks/`, `store/`, `components/`, `helpers/`.** Governs R4. (session-settled: user-directed — chosen over feature subfolders like `modules/chat/`: one layout everywhere.)
- **Lower-case kebab-case file names; identifiers and route files unchanged.** Governs R5. (session-settled: user-directed — chosen over keeping PascalCase/camelCase file names: consistency.)
- **`lib/` and `components/` stay unless one route subtree owns a file.** Governs R3. (session-settled: user-directed — chosen over moving app-wide lib code into `app/`: `lib/` is app-wide.)
- **This PR leaves `src/index.tsx`, `src/router.tsx` and `src/lib/global.css` where they are.** (session-settled: user-directed — chosen over bundling those changes here: another PR makes them.)

### Scope Boundaries

- No logic, styling or copy changes. The edits are file moves, import specifiers and path mentions.
- The parallel PR's changes (deleting `src/index.tsx`, renaming `router.tsx`, moving `global.css`) are not made here. If that PR merges first, follow its paths when merging.
- The structuring guide's example tree (`apps/docs/.../structuring-an-app.mdx`) still shows PascalCase names without kind folders. Changing the guide's convention is not part of this PR; record it as a follow-up in the PR body.
- Considered, not built: splitting `queryClient` out of the outbox into `lib/`. The graph shows the outbox is root-reached anyway (KTD3), so a split would be a code change with no placement benefit.

---

## Planning Contract

### Key Technical Decisions

- **KTD1. A leaf or flat route's modules folder is a sibling folder named after the route file.** `story.$id.tsx` gets `story.$id/modules/`, `$chatId.tsx` gets `$chatId/modules/`, and `index.tsx` gets `index/modules/`. This follows the existing `_tabs/chats/_lists.tsx` + `_lists/modules/` precedent. `routeFileIgnorePattern` drops `modules/`, so a folder holding only `modules/` adds no routes. Converting a route to `name/route.tsx` would rename route files, which the owner ruled out. The route-id diff (R6) proves this.
- **KTD2. Scope of a route.** `__root.tsx` and `route.tsx` own their folder. Any other route file `D/name.tsx` owns `D/name/`. A file's home is the longest common folder prefix of the scopes of every route that reaches it. A file reached by an app-wide entry (`router.tsx`, `index.tsx`, or a plugin entry in `app.json` such as `lib/theme.ts`, `lib/flags.ts` or `lib/env.ts`) is root-level.
- **KTD3. The outbox and its `queryClient` stay at root, in `app/modules/store/outbox.ts`.** `router.tsx` imports `queryClient`, and `__root` reaches the outbox through `RootEffects` → `incomingMessages` → `conversation`. `store/` explicitly covers query clients and outboxes. `router.tsx` imports from the new path.
- **KTD4. The chat stack stays at root.** `lib/persist.ts` type-imports `SendStatus` from `engine`, and the root effects reach `conversation`, which imports `controller`, `engine`, `format`, `metrics`, `outbox`, `uploads`, `review` and, through them, `mockServer` and `richText`. Moving the type to break the chain would be a code change. Record this in the PR as the reason those files stay at root.
- **KTD5. Imports keep the repo's relative style.** Each moved file's specifiers are recomputed, along with its importers'. The `@/` alias is not introduced; it would add churn beyond the move.
- **KTD6. Placement table.** Computed with the graph script on `integration/round-3` at 14bbfc89.

| From (`src/app/`) | To (`src/app/`) | Reached by | Kind reason |
|---|---|---|---|
| `modules/RootEffects.tsx` | `modules/components/root-effects.tsx` | `__root` | component |
| `modules/account.ts` | `modules/hooks/account.ts` | `__root` effects, `settings/$page` | exports `useAuth` (plus thin sign-out/app-lock actions) |
| `modules/incoming.ts` | `modules/store/incoming.ts` | `__root`, `share-to` | `createStore` |
| `modules/incomingMessages.ts` | `modules/helpers/incoming-messages.ts` | `__root` effects | service |
| `modules/runtime.ts` | `modules/helpers/runtime.ts` | `__root` effects | constants |
| `modules/search.ts` | `modules/helpers/search.ts` | `__root` effects | service |
| `modules/guard.ts` | `modules/helpers/guard.ts` | 10 routes in unrelated subtrees | constant guard |
| `modules/time.ts` | `modules/hooks/time.ts` | `_tabs/calls`, `_tabs/updates`, `_tabs/chats/_lists`, `story.$id` | hooks |
| `modules/updates.ts` | `modules/store/updates.ts` | `_tabs/updates/index`, `story.$id` | `createStore` |
| `modules/chat/controller.ts` | `modules/helpers/controller.ts` | root (KTD4) | list controller (engine-like) |
| `modules/chat/conversation.ts` | `modules/helpers/conversation.ts` | root (KTD4) | service |
| `modules/chat/engine.ts` | `modules/helpers/engine.ts` | root, `lib/persist` (KTD4) | engine |
| `modules/chat/format.ts` | `modules/helpers/format.ts` | root (KTD4) | formatting |
| `modules/chat/metrics.ts` | `modules/helpers/metrics.ts` | root (KTD4) | constants |
| `modules/chat/mockServer.ts` | `modules/helpers/mock-server.ts` | root via outbox | service |
| `modules/chat/outbox.ts` | `modules/store/outbox.ts` | root, `router.tsx` (KTD3) | outbox + query client |
| `modules/chat/review.ts` | `modules/helpers/review.ts` | root via conversation | service |
| `modules/chat/richText.ts` | `modules/helpers/rich-text.ts` | root via engine | parser |
| `modules/chat/uploads.ts` | `modules/helpers/uploads.ts` | root via conversation | service |
| `modules/chat/pickMedia.ts` | `modules/hooks/pick-media.ts` | `_tabs/chats/$chatId`, `attach.$chatId` | hook |
| `modules/storyPlayer.ts` | `story.$id/modules/store/story-player.ts` | `story.$id` only | shared mutable player ref |
| `_tabs/modules/tabIcon.ts` | `_tabs/modules/helpers/tab-icon.ts` | 5 `_tabs/*/route.tsx` | helper |
| `_tabs/chats/modules/ConversationScreen.tsx` | `_tabs/chats/$chatId/modules/components/conversation-screen.tsx` | `$chatId` only | component |
| `_tabs/chats/modules/RichTextView.tsx` | `_tabs/chats/$chatId/modules/components/rich-text-view.tsx` | `$chatId` only | native view |
| `_tabs/chats/modules/rows.tsx` | `_tabs/chats/$chatId/modules/components/rows.tsx` | `$chatId` only | row renderers |
| `_tabs/chats/modules/bindStats.ts` | `_tabs/chats/$chatId/modules/helpers/bind-stats.ts` | `$chatId` only | helper |
| `_tabs/chats/modules/composer.ts` | `_tabs/chats/$chatId/modules/helpers/composer.ts` | `$chatId` only | helper |
| `_tabs/chats/modules/sharePhoto.ts` | `_tabs/chats/$chatId/modules/helpers/share-photo.ts` | `$chatId` only | helper |
| `_tabs/chats/modules/theme.ts` | `_tabs/chats/$chatId/modules/helpers/theme.ts` | `$chatId` only | palette constants |
| `_tabs/chats/_lists/modules/NewChatFab.tsx` (+ `.android`) | `_tabs/chats/_lists/index/modules/components/new-chat-fab.tsx` (+ `.android`) | `_lists/index` only | component |
| `settings/modules/settingsPages.ts` | `settings/modules/helpers/settings-pages.ts` | `settings/index`, `settings/$page` | constants |
| `settings/modules/units.ts` | `settings/$page/modules/helpers/units.ts` | `settings/$page` only | formatting |

`lib/` and `components/`: none moves. `lib/env.ts` is the `@flyck/env` schema entry. `lib/purchases`, `lib/telemetry`, `lib/session` and `lib/signIn` reach only root-level code, so their home is the root. `components/ui.tsx` is shared across unrelated subtrees.

### Assumptions

- Mixed files take the kind of their main export. `account.ts` goes to `hooks/` because of `useAuth`. `settings-pages.ts` goes to `helpers/` because of its constants, even though it also has `useSettingsTitles`. `conversation.ts` goes to `helpers/` as a service, even though it caches controllers. The PR lists these as judgment calls.

---

## Implementation Units

### U1. Ownership script and baseline

**Goal:** a committed script that computes each modules file's home from the import graph and reports violations, plus a saved baseline route tree.
**Requirements:** R1, R2, R3, R9.
**Dependencies:** none.
**Files:** `packages/examples/chat-bench/scripts/module-ownership.ts` (new), `packages/examples/chat-bench/test/module-ownership.test.ts` (new).
**Approach:**
1. Port the scratch graph script (regex imports, relative and `@/` resolution with platform suffixes, the KTD2 scope rule, app-wide entries read from `app.json` plugin options plus `router`/`index`).
2. Print, for each modules file, its direct importers, the routes that reach it, its computed home and why. Exit non-zero when a file is not in `<home>/modules/<kind>/`, when a kind folder name is outside the four, when a name isn't kebab-case, or when a root `app/modules/` file has a single-subtree importer set.
3. Save `src/routeTree.gen.ts` route ids before any move. This is a gitignored or temporary copy for the diff, not committed.
**Test scenarios:**
- On the finished tree, the script exits 0.
- A file placed in a parent's `modules/` that only one child reaches is reported with its computed home.
- A PascalCase file name under `modules/` is reported.
**Verification:** `bun test test` runs the ownership test green after U2.

### U2. Move and rename files

**Goal:** every file in KTD6 is at its new path, recorded by git as a rename.
**Requirements:** R1, R2, R4, R5.
**Dependencies:** U1.
**Files:** every path in KTD6. Also `src/router.tsx` and `src/lib/persist.ts`, whose imports point into modules.
**Approach:**
1. `git mv` each file. For a change of case only on macOS, go through a temporary name.
2. Rewrite import specifiers in moved files and in every importer (routes, lib, router).
3. Remove the empty `app/modules/chat/` and `_tabs/chats/modules/`, and the `_lists/modules/` and old `settings/modules/` loose files.
**Test scenarios:** Test expectation: none -- pure moves. Typecheck and the ownership test from U1 cover it.
**Verification:** typecheck passes, `git status` shows renames, the ownership script exits 0, and the route ids match the baseline.

### U3. Update references

**Goal:** tests, docs and prose name the new paths.
**Requirements:** R8.
**Dependencies:** U2.
**Files:** `packages/examples/chat-bench/__tests__/*.harness.tsx`, `__tests__/app.ts`, `__tests__/lab/tab-press.harness.tsx`, `__tests__/lab/fixtures/tabsTree.tsx`, `test/engine.test.ts`, `test/richText.test.ts`, `test/persist.test.ts`, `README.md`, `FEATURES.md`, `src/lib/locales/messages.pot`, `src/lib/locales/es.po`. Grep the repo for old names, including `apps/docs/content`.
**Approach:** grep for every old path and base name, update each one, and re-grep until nothing matches. Regenerate the Lingui catalogs with `bun run generate:messages`, so their `#:` source references name the new paths and the next install doesn't churn a tracked file.
**Test scenarios:** Test expectation: none -- reference updates. Typecheck (which includes `__tests__`) and unit tests cover the imports.
**Verification:** a grep for old paths returns nothing, and the docs build passes.

---

## Verification Contract

- `bun run --cwd packages/examples/chat-bench typecheck`, `bun run --cwd packages/examples/chat-bench test`, `vp lint .` (after `bun run generate:examples`), `bun run format:check`, `bun run --cwd apps/docs build`, and `bun test packages/flyck/src/cli/links.test.ts`.
- The route ids in `src/routeTree.gen.ts` are identical before and after the move.
- `bun packages/examples/chat-bench/scripts/module-ownership.ts` exits 0, and its output goes in the PR body.
- iOS development smoke run with the T3 device tools on a dedicated `flyck-modules` simulator: launch, sign in, open a chat and send a message, open settings, open a deep link.

## Definition of Done

- Every file in KTD6 is at its target and git records it as a rename. No empty folders, and no leftover old folders.
- All Verification Contract checks pass.
- The PR body carries the before/after tree, the move table with importer reasons, any kind misfits (none expected), the route-id comparison, the smoke result, and the guide follow-up.
- No experimental or abandoned code is left in the diff.
