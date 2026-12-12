---
title: Chat feature ownership in chat-bench - Plan
type: refactor
date: 2026-12-12
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Chat feature ownership in chat-bench - Plan

## Goal Capsule

- **Objective:** A reader of `packages/examples/chat-bench` finds the chat feature's code under the chats route, and the app's root holds only code that unrelated parts of the app share. The ownership script proves this, and the docs guide teaches the same layout. The app behaves exactly as before.
- **Means:** Break the three import chains that pin chat code to `src/app/modules/` (KTD1, KTD2, KTD3), invert the two outside-chats send paths through a root-level port (KTD4), then move every file the ownership script places under `app/_tabs/chats/` (KTD6).
- **Authority:** Settled decisions (KTD1–KTD3, KTD5–KTD8) > this plan's Requirements > unit Approach text. `scripts/module-ownership.ts` is the arbiter of placement.
- **Execution profile:** one PR against `integration/round-3`. Moves are `git mv` renames; behaviour changes are limited to where code lives and which module imports which.
- **Stop conditions:** stop if a move would change `src/routeTree.gen.ts`, if any chat engine unit test needs more than an import-path edit, or if the device smoke run shows a behaviour difference (incoming message, unread badge, notification, outbox delivery, persisted messages, deep link).
- **Who finishes:** the implementing agent runs every check in the Verification Contract, including the iOS device smoke run, and opens the PR. The project owner merges.

---

## Product Contract

### Summary

Move `queryClient` into `src/lib/query-client.ts`, move `SendStatus` into `src/lib/persist.ts`, and turn incoming-message handling into a chats-owned hook that the root mounts through one sanctioned entry. Give `share-to` and `attach.$chatId` a small root-level send port that the chats feature registers, so they stop importing chat internals. Then move the engine, controller, conversation, outbox, uploads and their helpers to `app/_tabs/chats/modules/`, extend the ownership script to enforce the new rules, and rewrite the "Structuring an app" guide around chat-bench's real layout.

### Problem Frame

PR #59 placed every `modules/` file by its importers, but three import chains made the chat feature look app-wide: `router.ts` imports `queryClient` from the outbox, `lib/persist.ts` type-imports `SendStatus` from the engine, and the root's effects reach `conversation` through `incoming-messages`. A fourth reach, not one of the three named chains, also holds: `share-to.tsx` and `hooks/pick-media.ts` (used by `attach.$chatId.tsx`) call `chatFor`, `send` and `sendPicked` from `conversation`. While any of these stands, the script honestly places the whole chat closure at the root, and the docs guide's example tree (PascalCase names, flat `modules/`) no longer matches the convention #59 set.

### Requirements

**Import chains**

- R1. `src/router.ts` gets `queryClient` from `src/lib/`, and the outbox keeps only chat's sending logic (KTD1).
- R2. No file in `src/lib/` or `src/components/` imports from `src/app/`, and the ownership script fails if one does (KTD2, KTD5).
- R3. The root reaches chat code only through one sanctioned entry owned by the chats subtree, which the script recognises and the guide documents (KTD3, KTD5).
- R4. `share-to` and `attach.$chatId` send into a chat without importing chat internals (KTD4).

**Placement**

- R5. Every file the ownership script places under `app/_tabs/chats/` (or deeper) lives there, in a `hooks/`, `store/`, `components/` or `helpers/` folder under a kebab-case name, and the script passes (KTD6).
- R6. Files still shared by unrelated subtrees stay at the root, and the PR says which and why.
- R7. File names in `src/lib/` and `src/components/` are kebab-case too, and the script checks them (KTD7).

**Behaviour**

- R8. Incoming simulated messages, their unread counts and notifications, and the outbox replay of sends queued before launch all work while the user is on any tab, as before.
- R9. `src/routeTree.gen.ts` is byte-identical, and the chat engine's unit tests change only in import paths.

**Docs**

- R10. The "Structuring an app" guide's example tree and rules match chat-bench's conventions and name the ownership script as how chat-bench stays honest (KTD8).

### Key Decisions

- **Ownership by importers, kind folders, kebab-case names; the script must pass and may only get stricter.** (session-settled: user-directed — chosen over keeping chat code at the root for convenience or loosening the script: the project owner's ownership rule.) Governs R2, R5, R7.
- **Files reached from outside `_tabs/chats` go to their honest nearest common parent, named in the PR.** (session-settled: user-directed — chosen over forcing them under chats: the rule must stay honest.) Governs R6.
- **Behaviour stays identical and the route tree untouched.** (session-settled: user-directed — chosen over route changes or behaviour drift: this is a move refactor.) Governs R8, R9.

### Scope Boundaries

- Route files are not renamed or moved; `routeTree.gen.ts` stays byte-identical.
- `src/components/ui.tsx`, `src/lib/directory.ts`, `src/lib/store.ts` and the other `lib/` files stay app-wide; the script already shows unrelated subtrees share them.
- Test file names under `test/` are renamed to kebab-case after the files they test: `signIn.test.ts` follows `lib/sign-in.ts` (KTD7) and `richText.test.ts` follows the `rich-text` helper it imports. Harness file names under `__tests__/` already conform.
- Considered and not built: a runtime guard that throws if the send port is used before registration. The chats entry registers it while the route tree is imported, before any screen can render. A missing registration would fail the share harness (which sends through the port, U3) and the device smoke run's attach step. Evidence that would change this: a route that sends during module evaluation.

#### Deferred to Follow-Up Work

- Converting relative imports to the `@/` alias the guide recommends; chat-bench uses relative paths throughout, and changing that is a separate sweep.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **`queryClient` moves to `src/lib/query-client.ts`, which also calls `mount()`.** The outbox and the router import it from there. (session-settled: user-directed — chosen over leaving `queryClient` in the outbox: the query client is app-wide infrastructure.) The comment about mounting before the router exists moves with it.
- KTD2. **`SendStatus` is defined in `src/lib/persist.ts` beside `StoredMessage`, and the engine re-exports it.** The type describes a stored message's status, so it belongs with the stored shape; the engine's re-export keeps `controller.ts`, `outbox.ts` and the unit tests importing it from the engine unchanged. (session-settled: user-directed — chosen over `lib/` importing types from `app/`: `lib/` must never import from `app/`.) The engine's type-only import from `lib/` is erased at build time, so the engine stays pure for `bun test`.
- KTD3. **The chats subtree owns a hook, `app/_tabs/chats/modules/hooks/use-chats-background.ts`, and `root-effects.tsx` calls it: the root's one sanctioned import from a subtree.** The hook starts and stops the simulated incoming messages on sign-in and sign-out (reading `appRuntime.simulateIncoming` at effect time, as now), owns the translated notification words, imports the outbox so its handlers are registered at launch for replay, and registers the send port (KTD4). Flyck offers no subtree-level background mechanism: root options carry `shellComponent` and extension options, and a tab's route component mounts only when that tab is visited, so a chats `route.tsx` effect would stop incoming messages on a deep link straight to another tab. (session-settled: user-directed — chosen over leaving the `incoming-messages` → `conversation` chain at the root: the owner's ownership rule, with at most one documented root entry.)
- KTD4. **`share-to` and `pick-media` send through a root-level port, `app/modules/helpers/send-to-chat.ts`, which the chats entry fills at launch.** The port declares the two operations the outside routes use (send a text, send picked media with upload words) and holds the implementation the chats feature registers; it owns the `UploadWords` type, which `uploads.ts` then imports. Without the port, `share-to.tsx` and `attach.$chatId.tsx` (through `pick-media`) reach `conversation`, and the script would honestly keep the engine, controller, outbox, uploads and every helper below them at the root. The registered implementation calls the same `send(chatFor(id), …)` and `sendPicked(chatFor(id), …)` as today, so review-prompt counting, pending rows and uploads behave the same. Alternative considered: accept the honest root placement and move only `incoming-messages`; rejected because it leaves the request's objective unmet while a plain dependency inversion, the technique KTD2 already uses, removes the reach.
- KTD5. **The ownership script learns three rules.** First, a constant names the root's single sanctioned mount; when the root route reaches it, that reach is credited to the mount's own subtree, so the mount and everything below it are placed as the subtree's. This credit is the one exception KTD3's settled decision authorises (the script "treats it as the root's single sanctioned dependency"); every other rule only gets stricter. `placements()` takes the mount list as a parameter defaulting to chat-bench's constant, so test fixtures pass their own mount or none. More than one mount in the list passed, or a listed mount that does not exist, is a violation. Second, any import from `lib/` or `components/` into `app/` is a violation. Third, the kebab-case name check covers `lib/` and `components/` files (KTD7). A root import of any other subtree file needs no new rule: the root's reach puts that file's home at `app`, which the existing placement check already flags.
- KTD6. **Moves follow the script's output, not a hand list.** After U1–U4, run the script and `git mv` each file it flags into `<home>/modules/<kind>/`. Expected result, to be confirmed by the script: `controller`, `conversation`, `engine`, `format`, `incoming-messages`, `metrics`, `mock-server`, `review`, `rich-text` and `uploads` go to `app/_tabs/chats/modules/helpers/`, and `outbox` to `app/_tabs/chats/modules/store/`. `guard`, `runtime`, `search`, `send-to-chat`, `account`, `pick-media`, `time`, `incoming` (shares) and `updates` stay at the root, because unrelated subtrees or the root route itself use them.
- KTD7. **`lib/persistRules.ts` becomes `lib/persist-rules.ts` and `lib/signIn.ts` becomes `lib/sign-in.ts`.** The kebab-case rule covers every file name; these are the only two non-conforming source files outside route files.
- KTD8. **The guide's example stays the generic orders app, rewritten to chat-bench's conventions, with chat-bench quoted as the live example.** The tree gains kind folders, kebab-case names, a flat route's sibling folder (`orders/$id.tsx` with `orders/$id/modules/`) and a root `modules/` that holds only cross-feature code. A new section covers checking ownership: the rule, the one sanctioned root entry, `lib/` never importing `app/`, and chat-bench's script, run with an ```npm block using `npx`. The npm command must be one that was run successfully during implementation; if `npx tsx` cannot run the script, the block names a runner that can.

### High-Level Technical Design

Import edges before and after. Solid arrows are imports; the dashed edge is registration at launch.

```mermaid
flowchart TB
  subgraph Before
    R1[router.ts] --> O1[app/modules/store/outbox]
    P1[lib/persist.ts] -. type .-> E1[app/modules/helpers/engine]
    RE1[root-effects] --> IM1[incoming-messages] --> C1[conversation]
    ST1[share-to] --> C1
    PM1[pick-media] --> C1
    C1 --> O1
    C1 --> E1
  end
```

```mermaid
flowchart TB
  subgraph After
    R2[router.ts] --> Q2[lib/query-client]
    O2[chats/modules/store/outbox] --> Q2
    E2[chats/modules/helpers/engine] -. type .-> P2[lib/persist.ts]
    RE2[root-effects] -->|sanctioned mount| H2[chats/modules/hooks/use-chats-background]
    H2 --> IM2[chats incoming-messages] --> C2[chats conversation]
    H2 --> O2
    H2 -. registers .-> S2[app/modules/helpers/send-to-chat]
    ST2[share-to] --> S2
    PM2[pick-media] --> S2
    C2 --> O2
    C2 --> E2
  end
```

### Assumptions

- The outbox's paused sends replay only when `createOutbox` has registered its handlers, which happens when `outbox.ts` is evaluated; today the router's import forces that at launch. The sanctioned hook's import of the outbox keeps it at launch, because `__root.tsx` and its imports load with the route tree.
- `share.harness.tsx` and the other harnesses import `conversation` directly, so only their import paths change.
- `docs/solutions/developer-experience/stale-dev-server-keeps-old-router-plugin.md` and `packages/flyck/src/cli/links.test.ts` read chat-bench's `routeTree.gen.ts` or routes, not moved modules; U7 confirms by grep.

### Sequencing

U1 → U2 → U3 → U4 are the chain breaks and can land in that order; each keeps the app compiling. U5 extends the script and its tests once the chains are gone. U6 runs the script and moves files. U7 updates every path reference. U8 rewrites the guide. Device verification runs last, on the final tree.

---

## Implementation Units

### U1. Query client in lib

- **Goal:** Break chain 1.
- **Requirements:** R1; KTD1.
- **Dependencies:** none.
- **Files:** create `packages/examples/chat-bench/src/lib/query-client.ts`; modify `packages/examples/chat-bench/src/router.ts`, `packages/examples/chat-bench/src/app/modules/store/outbox.ts`.
- **Approach:** Move the `QueryClient` construction, its `mount()` call and its comment into `lib/query-client.ts`. The router and the outbox import it from there; the outbox no longer exports it. Check that nothing else imports `queryClient` from the outbox.
- **Test scenarios:**
  - The ownership script no longer lists `router.ts` among the outbox's reachers.
  - Typecheck passes with the router importing from `lib/`.
  - The `persist` harness's offline test (send while offline, flush on reconnect) still covers the outbox using the shared client; it runs in the device pass.
- **Verification:** `router.ts` imports nothing under `app/`.

### U2. SendStatus in lib

- **Goal:** Break chain 2.
- **Requirements:** R2; KTD2.
- **Dependencies:** none.
- **Files:** modify `packages/examples/chat-bench/src/lib/persist.ts`, `packages/examples/chat-bench/src/app/modules/helpers/engine.ts`.
- **Approach:** Define `SendStatus` in `persist.ts` and drop its import from the engine. The engine imports the type from `lib/persist` and re-exports it, so its other importers need no change.
- **Test scenarios:**
  - `test/engine.test.ts` and `test/richText.test.ts` pass unchanged.
  - `grep` finds no import from `app/` in `src/lib/`.
- **Verification:** `lib/persist.ts` imports only from `lib/` and packages.

### U3. Send port for routes outside chats

- **Goal:** Remove the `share-to` and `pick-media` reach into `conversation`.
- **Requirements:** R4; KTD4.
- **Dependencies:** none.
- **Files:** create `packages/examples/chat-bench/src/app/modules/helpers/send-to-chat.ts`; modify `packages/examples/chat-bench/src/app/share-to.tsx`, `packages/examples/chat-bench/src/app/modules/hooks/pick-media.ts`, `packages/examples/chat-bench/src/app/modules/helpers/uploads.ts`.
- **Approach:**
  1. The port module exports the `UploadWords` type, a registration function the chats feature calls once, and two send functions that delegate to the registered implementation.
  2. `share-to.tsx` and `pick-media.ts` call the port's functions with the chat id instead of `chatFor` plus `send`/`sendPicked`.
  3. `uploads.ts` imports `UploadWords` from the port and re-exports it if any importer still expects it there.
  4. `__tests__/share.harness.tsx`'s "what the row's tap does" step calls the port's text send instead of `send(chatFor(…))`, so a harness goes through the port.
- **Test scenarios:**
  - `share` harness: sends shared text through the port to the chat picked in Share to…, with the text arriving in that conversation (device pass).
  - `upload` harness: a picked photo shows with progress, then sends and stores (device pass).
  - The ownership script shows `conversation` reached only by chats routes and the sanctioned mount once U4 lands.
- **Verification:** neither `share-to.tsx` nor `pick-media.ts` imports `conversation`.

### U4. Chats-owned background hook

- **Goal:** Break chain 3 with one sanctioned root entry.
- **Requirements:** R3, R8; KTD3.
- **Dependencies:** U1, U3.
- **Files:** create `packages/examples/chat-bench/src/app/_tabs/chats/modules/hooks/use-chats-background.ts`; modify `packages/examples/chat-bench/src/app/modules/components/root-effects.tsx`.
- **Approach:**
  1. The hook takes whether the user is signed in, owns the notification words (`Reply`, `Message`, `Send`) through `useT`, and starts the incoming-message timer when signed in and `appRuntime.simulateIncoming` is on, stopping it on sign-out or unmount.
  2. At module load the hook's file imports the outbox for its handler registration and registers the send port with `conversation`'s `send`/`sendPicked` over `chatFor`.
  3. `root-effects.tsx` keeps the search index and the prompts, drops `startIncomingMessages` and its words, and calls the hook once.
- **Test scenarios:**
  - `features` harness: delivers a simulated message to another chat as unread, and sends a reply typed in a notification through the outbox (device pass).
  - Device smoke: with the user on the Calls tab, a simulated message arrives, the Chats tab badge counts it and the notification shows.
  - Device smoke: a send queued before relaunch is delivered after relaunch without opening the chat first.
- **Verification:** `root-effects.tsx` imports exactly one file under `app/_tabs/`.

### U5. Ownership script rules

- **Goal:** Make the script enforce the sanctioned mount, `lib/` and `components/` never importing `app/`, and kebab-case names there.
- **Requirements:** R2, R3, R7; KTD5.
- **Dependencies:** U1–U4 (so the real app passes).
- **Files:** modify `packages/examples/chat-bench/scripts/module-ownership.ts`, `packages/examples/chat-bench/test/module-ownership.test.ts`.
- **Approach:**
  1. Add the sanctioned-mount constant, accept the mount list as a `placements()` parameter (KTD5), and credit a root reach of it to its subtree's scope, with a reason string that names the mount. Existing fixtures pass an empty list.
  2. Report every `lib/` or `components/` import that resolves under `app/`.
  3. Apply the kebab-case check to `lib/` and `components/` file names.
  4. Update the header comment to state the three new rules.
  5. The existing test whose fixture has `lib/env.ts` importing from `app/` changes so it still proves app-wide entries keep their files at the root without breaking the new rule.
- **Test scenarios:**
  - A fixture where the root imports a subtree's listed mount, which imports a helper: both are placed in the subtree, with no violation.
  - The same fixture with the root importing a second subtree file: that file is flagged as belonging at `app`.
  - Two listed mounts, or a listed mount missing from disk: a violation names it.
  - A fixture where `lib/x.ts` imports `app/modules/helpers/y.ts`: the violation names both files.
  - A fixture with `lib/fooBar.ts`: flagged as not kebab-case.
  - The real chat-bench app has no violations.
- **Verification:** `bun scripts/module-ownership.ts` exits 0 and the unit tests pass.

### U6. Move files to their homes

- **Goal:** Put every flagged file where the script places it.
- **Requirements:** R5, R6, R7, R9; KTD6, KTD7.
- **Dependencies:** U5.
- **Files:** `git mv` from `packages/examples/chat-bench/src/app/modules/{helpers,store}/` to `packages/examples/chat-bench/src/app/_tabs/chats/modules/{helpers,store}/` per the script's output; `git mv packages/examples/chat-bench/src/lib/persistRules.ts` to `persist-rules.ts` and `lib/signIn.ts` to `sign-in.ts`; rename `test/richText.test.ts` and `test/signIn.test.ts` to kebab-case; edit import specifiers in every importer.
- **Approach:** Run the script, move each flagged file, fix specifiers, rerun until clean. Record each file's final home and reason for the PR's table.
- **Test scenarios:**
  - `git diff -M --stat` records every move as a rename.
  - `routeTree.gen.ts` matches `origin/integration/round-3` byte for byte.
  - `test/engine.test.ts` diff is import lines only.
- **Verification:** the script reports no violations and typecheck passes.

### U7. Path references outside src

- **Goal:** Keep harnesses, tests and docs pointing at real files.
- **Requirements:** R9.
- **Dependencies:** U6.
- **Files:** `packages/examples/chat-bench/__tests__/*.harness.tsx`, `packages/examples/chat-bench/__tests__/app.ts`, `packages/examples/chat-bench/test/*.test.ts`, `packages/examples/chat-bench/FEATURES.md`, `packages/examples/chat-bench/README.md`, plus any repo file that a grep for `chat-bench/src` or the moved paths finds.
- **Approach:** Grep the repo for each old path and every `app/modules/helpers/<moved>` and `app/modules/store/outbox` reference; update them. Leave historical plan documents under `docs/plans/` alone.
- **Test scenarios:**
  - Typecheck covers the harness files (they are in the tsconfig include); it passes.
  - `bun test` in `packages/flyck` for `src/cli/links.test.ts` passes.
- **Verification:** a grep for the old paths returns only historical plans.

### U8. Structuring an app guide

- **Goal:** Teach the final conventions with chat-bench as the live example.
- **Requirements:** R10; KTD8.
- **Dependencies:** U6 (paths quoted from the final tree).
- **Files:** modify `apps/docs/content/docs/(framework)/guides/structuring-an-app.mdx`.
- **Approach:**
  1. Rewrite the `<Files>` tree with kebab-case names, kind folders in every `modules/`, `orders/$id/modules/` beside `orders/$id.tsx`, `router.ts` as the only entry and `global.css` in `src/app/`.
  2. Update the rules of thumb: ownership by importers, kind folders, kebab-case, `lib/` and `components/` never importing `app/`, and the one sanctioned root entry for a feature's always-on work.
  3. Add a short section on checking ownership that points at chat-bench's `scripts/module-ownership.ts` and quotes chat-bench's chats subtree as the example, with an ```npm command block using `npx`.
- **Test expectation:** none -- documentation; the docs build is the check.
- **Verification:** `bun run --cwd apps/docs build` succeeds and the page renders the new tree.

---

## Verification Contract

| Gate | Command or method | Proves |
| --- | --- | --- |
| Route tree | `bun run generate:examples`, then `git diff --exit-code origin/integration/round-3 -- packages/examples/chat-bench/src/routeTree.gen.ts` | R9 |
| Typecheck | `bun run --cwd packages/examples/chat-bench typecheck` | U1–U7 compile |
| Unit tests | `bun run --cwd packages/examples/chat-bench test` | engine, ownership, persist, stores, sign-in |
| Ownership | `bun packages/examples/chat-bench/scripts/module-ownership.ts` exits 0 | R2, R3, R5, R7 |
| Lint | `vp lint .` from the repo root after `bun run generate:examples` | lint clean |
| Format | `bun run format:check` | formatting |
| Docs | `bun run --cwd apps/docs build` | R10 |
| Other readers | `bun test src/cli/links.test.ts` in `packages/flyck` | external readers of chat-bench |
| Device smoke (iOS) | T3 device tools on a new `flyck-chat-move` simulator: launch and sign in; on another tab receive a simulated message with its badge or notification; open the chat and send, see it delivered; attach a photo from the attach sheet and see it upload and send; relaunch and see persisted messages; open a deep link. Share to… has no iOS entry point (Android share sheet), so the share harness covers the port's text path | R4, R8 |

## Definition of Done

- Every gate in the Verification Contract passed on the final commit, with outputs reported.
- `root-effects.tsx` imports exactly one file from `app/_tabs/`, and the script names it as the sanctioned mount.
- The PR body carries the before/after tree of `src/app` and `src/lib`, the move table with reasons, the files still at the root and why, and the script output.
- No abandoned-attempt code, debug logging or temporary files remain in the diff; the `flyck-chat-move` simulator is deleted.
