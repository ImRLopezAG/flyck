---
title: Performance Round 2 Stacked Delivery - Plan
type: perf
date: 2026-12-10
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Performance Round 2 Stacked Delivery - Plan

## Goal Capsule

- Objective: Flyck apps built from main get the round-2 performance work (Nitro UI 0.6.0 fixes, styling with no re-render on theme or press, faster lists, fewer framework re-renders, smaller bundles) and accurate docs, and each piece reaches main as a pull request that can be reviewed on its own, without every pull request waiting on native device builds.
- Means: a three-level stack of pull requests, with the dependency upgrade under all the feature work (KTD1, KTD2), and native CI builds only on main or on request (KTD3).
- Authority: the user's settled decisions (KTD1–KTD4, KTD6) > this plan's other KTDs > the research notes in `docs/research/`.
- Stop conditions: Nitro UI 0.6.0 cannot carry one of our patch areas without a rewrite (stop that unit and report; do not fork upstream). A level-3 branch cannot be rebased onto level 2 without changing its behaviour (stop it, report, and leave its old branch intact). Any force-push to `main`.
- Execution profile: several PRs, stacked. Level 1 `perf/round-2` → `main`. Level 2 `perf/nitro-ui-0.6` → `perf/round-2`. Level 3, each → `perf/nitro-ui-0.6`: `perf/styling-native`, `perf/list-round-4`, `perf/framework-renders`, `docs/round-2-audit`. One subagent per branch builds it and opens its PR. The orchestrator owns the order, the rebases between levels, and links every PR.
- Who finishes: the orchestrator; merging stays with the user.

## Product Contract

### Summary

Round 2 already exists as finished but unpushed work on local branches (docs audit, framework re-renders, Tailwind vs StyleX, native colour pairs, dependency audit, plus a list round in progress), all built on Nitro UI 0.4.0. Nitro UI 0.6.0 is out. This plan ships the upgrade first and re-bases every other piece onto it as its own PR, then runs one combined list benchmark. It also stops CI from building native apps on every pull request.

### Problem Frame

The round's work was merged into one integration branch on 0.4.0. Reviewing it as one diff is hard, and every piece that touches the Nitro UI renderer patch would have to be redone once we move to 0.6.0. Every pull request also runs iOS and Android native builds in CI (`minimal-app`), which is slow and, per the user, only needed for main.

### Requirements

Delivery shape

- R1. Each piece of round-2 work reaches `main` through a reviewable PR at its stack level (KTD1, KTD2).
- R2. Every level-3 branch is built and verified on Nitro UI 0.6.0, not 0.4.0.
- R3. Each PR states its base, what it changes, and how it was verified, and links the PRs it waits on.

Dependency upgrade

- R4. All `nitro-ui-*` packages move to 0.6.0 together. Flyck's patches apply cleanly, and the patched behaviour (gestures, keyboard dismiss, splash hold, tab bar, push pictures, List per-cell rebind) still works.
- R5. Release source maps keep working for `@flyck/telemetry` after the `-bundler` patch is deleted.
- R6. Low-risk dependency bumps from `docs/research/dependency-perf-audit.md` ship in the same level.

Feature work on 0.6.0

- R7. Native light/dark colour pairs and the native pressed style keep their zero-render behaviour on both platforms.
- R8. The Tailwind/StyleX build and runtime improvements and the benchmark harness ship unchanged in behaviour.
- R9. The framework re-render fixes keep their render-count tests green. The drawer navigator is tree-shaken from apps that do not use it.
- R10. The docs match the code on 0.6.0, including the upgrade's API change.
- R11. One combined list benchmark (0.6.0 plus the round-four List changes) is published, run in parallel on several identical devices.

CI

- R12. Pull requests run no native iOS or Android builds. Pushes to `main` run them, and so does a manual trigger on any branch.
- R13. Releases still require full CI, native builds included, on the release commit on `main`.

### Scope Boundaries

- Not upgrading `rolldown`, `nitro-core`, React or `react-reconciler`, because Nitro UI 0.6.0 pins them exactly.
- `vite-plus` 1.10 is deferred: the audit flags a cache environment change that needs its own check.
- No device tests in CI. The device harness suites stay local (`packages/examples/chat-bench/__tests__`).
- No upstream PRs are opened. The candidates stay listed in `docs/upstream-watch.md`.

### Deferred to Follow-Up Work

- i18n polyfills: one locale table ships twice in chat-bench (about 240 KiB). It needs formatjs internals or an upstream change (`docs/research/framework-perf.md`).
- Native partial-layout setter for `dark:p-*`, breakpoints and safe area. It needs Nitro UI to expose the per-root layout pass (`docs/research/styling-rerenders.md`).
- The Static Hermes bump (nitro-ui#1369): taken with the Nitro UI release that carries it.
- Code bugs found by the docs audit that need a product decision: `flyck update publish --bundle` without `--framework-hash` records `unknown` and blocks the next publish (`packages/updates/src/cli/publish.ts`). `onTransitionStart`/`onTransitionEnd`/`onTabPress`/`onTabLongPress` are typed but never fire (`packages/flyck/src/router/augment.ts`).

## Planning Contract

### Key Technical Decisions

- KTD1. Three-level stack: `perf/round-2` (level 1, → `main`), `perf/nitro-ui-0.6` (level 2, → `perf/round-2`), and the level-3 feature branches (→ `perf/nitro-ui-0.6`). (session-settled: user-directed — chosen over one PR into main or siblings on the 0.4.0 integration branch: the user wants a reviewable stack with every feature built on the upgraded dependencies.) This splits more than the plan default (one PR) would; the split reason for every group is this user direction.
- KTD2. The dependency upgrade sits below all feature work. (session-settled: user-directed — chosen over upgrading after the feature work: feature branches must be built on the upgraded dependencies.)
- KTD3. `minimal-app` runs only on `push` to `main` and on `workflow_dispatch`. Its job condition changes from "code changed" to "not a pull request and code changed". `workflow_dispatch` takes a `platform` input (`both`, `ios`, `android`) that filters the matrix, so a branch can be built on request from the Actions tab or `gh workflow run ci.yml --ref <branch> -f platform=ios`. The `gate` job is unchanged and still runs on PRs. (session-settled: user-directed — chosen over native builds on every PR: slow, and not needed before merge.) `release.yml` already requires a successful `push` CI run on `main` for the release commit (`.github/workflows/release.yml`, the "Require successful CI" step), and that run still includes `minimal-app`, so R13 holds without changes.
- KTD4. Subagents build each branch and open its PR with the right base. The orchestrator links each PR and rebases the stack when a lower level changes. (session-settled: user-directed — chosen over the orchestrator doing everything inline: parallel work, with the orchestrator coordinating.)
- KTD5. Level-3 branches are rebuilt from the existing agent branches by cherry-picking their own commits onto `perf/nitro-ui-0.6`, not by rebasing the 0.4.0 integration branch. Changes to `patches/nitro-ui-renderer@0.6.0.patch` are re-applied to the 0.6.0 sources in `node_modules` and regenerated with `bun patch --commit`, never hand-merged hunk by hunk. Generated nitrogen headers are regenerated, not cherry-picked.
- KTD6. One combined list benchmark after the upgrade, on several identical devices in parallel: 3 iPhone 18 Pro simulators and 3 Android emulators cloned from `Medium_Phone_API_37.0`. Every device runs all three lists, interleaved, so device differences cannot favour one list. (session-settled: user-approved — chosen over benchmarking before the upgrade: one long run instead of two.) The benchmark ships in the list PR because it measures that PR's change.
- KTD7. Shared files and merge order. The renderer patch is one generated file, so the level-3 PRs that touch it (`perf/styling-native`, then `perf/list-round-4`) merge in that order, and the later one regenerates the patch on top. `docs/upstream-watch.md` is edited only in `docs/round-2-audit`: the styling branch's two candidate rows move there. Everything else in level 3 touches separate files.
- KTD8. Bench baselines move to React Native 0.89 and the latest FlashList v2 and Legend List releases, in the list PR, before the combined run, so the comparison is fair (`docs/research/dependency-perf-audit.md`).

### High-Level Technical Design

```mermaid
graph TD
  main["main"]
  L1["perf/round-2 (level 1): CI native builds on main + manual, this plan"]
  L2["perf/nitro-ui-0.6 (level 2): Nitro UI 0.6.0, patches rebased, low-risk bumps"]
  S["perf/styling-native: Tailwind/StyleX perf + native colour pairs and press"]
  L["perf/list-round-4: List round four + RN 0.89 baselines + combined benchmark"]
  F["perf/framework-renders: re-render fixes, offline queue + drawer tree-shaking"]
  D["docs/round-2-audit: docs audit, dependency audit, small fixes"]
  L1 --> main
  L2 --> L1
  S --> L2
  L --> L2
  F --> L2
  D --> L2
  S -. "merge order (renderer patch)" .-> L
```

### Assumptions

- The 0.4.0 integration branch (`perf/round-2-integration`) and the agent branches stay intact as the source for cherry-picks until their level-3 PRs merge.
- The list round-four agent finishes on its 0.4.0 branch. Its commits are ported like the others, and any A/B numbers it reports are labelled pre-0.6.0.
- `gh` is authenticated for `ImRLopezAG/flyck`. `main` has no branch protection, so the stack only needs the PR bases to be right.

### Risks & Dependencies

- Patch rebase onto 0.6.0 is the largest risk: 0.6.0 edits `ViewState.kt`, `CustomViewController.swift`, `List.tsx`, `ListDataSource.ts`, `HybridNavigationTabs.kt` and `HybridNavigationStack.kt`, all of which our patches touch. Mitigation: U2 checks each `[flyck patch]` area against upstream and drops parts upstream now covers (for example #1209 per-cell rebind, if merged).
- `@flyck/telemetry` source maps: upstream writes one composed map; our telemetry expects `.hbc.map` plus `.js.map`. U2 must change telemetry, not keep the bundler patch.
- Running 6 devices at once on one Mac adds contention noise to U6. Interleaving every list on every device spreads it evenly, and the published min–max shows it.
- With no native builds on PRs, a level-2 or level-3 PR can break native compilation unnoticed. Mitigation: U2 and the level-3 units that touch native code verify with local device builds, and the orchestrator runs the manual CI trigger on `perf/nitro-ui-0.6` before asking for a merge.

### Sources & Research

- `docs/research/dependency-perf-audit.md`, `docs/upstream-watch.md` (0.6.0 contents, pins, upstream PRs).
- `docs/research/styling-rerenders.md`, `docs/research/styling-benchmark.md`, `docs/research/framework-perf.md`, `docs/research/list-benchmark.md`.
- `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `scripts/workflow-pins.test.ts`.

## Implementation Units

### PR 1: perf/round-2 → main

Waits on: nothing.

### U0. Reset level 1 to main

**Goal:** make `perf/round-2` hold only level-1 work, so each piece reaches review in its own PR.
**Requirements:** R1.
**Dependencies:** none.
**Files:** none (branch operation).
**Approach:**
1. `perf/round-2` currently equals `perf/round-2-integration`: `origin/main` plus 28 round-2 commits, all from the pieces listed in this plan.
2. Keep `perf/round-2-integration` as the cherry-pick source. Reset `perf/round-2` to `origin/main`. The branch has never been pushed, so nothing is lost or rewritten for anyone else.
3. Commit this plan and U1 on it.

The comparison is against `origin/main`. The local `main` checkout is stale (339 commits behind), so diffs against it overstate the round.
**Test expectation:** none — branch bookkeeping. `git log origin/main..perf/round-2` shows only the plan and U1 commits.

### U1. Native CI builds on main and on request

**Goal:** stop native builds on PRs, keep them on main, and add a manual trigger.
**Requirements:** R12, R13.
**Dependencies:** U0.
**Files:** `.github/workflows/ci.yml`, `scripts/workflow-pins.test.ts` (if it pins triggers), `docs/plans/2026-12-10-2029-perf-round-2-stacked-delivery-plan.md`.
**Approach:**
1. Add `workflow_dispatch` with a `platform` choice input (`both`, `ios`, `android`). Include the event name in the concurrency group, so a dispatch on a main commit can never replace that commit's pending `push` run, which `release.yml` requires.
2. Gate `minimal-app` on "event is not `pull_request`" and code changed. Filter the matrix by the input when dispatched.
3. Update the comments that say PRs build the starter, and the docs that describe CI (`apps/docs/content/docs/guides/testing.mdx` if it mentions it).
**Patterns to follow:** the existing `changes` → `if:` pattern in `ci.yml`. Pinned action SHAs stay pinned.
**Test scenarios:**
- A PR with code changes runs `changes` and `gate`, and `minimal-app` is skipped.
- A push to `main` runs `minimal-app` for both platforms.
- `workflow_dispatch` with `platform=ios` runs only the iOS leg. With `both` it runs both.
- `scripts/workflow-pins.test.ts` still passes.
**Verification:** `bun run test:scripts`. Run `actionlint` if available. The PR's own checks show `minimal-app` skipped.

### PR 2: perf/nitro-ui-0.6 → perf/round-2

Waits on: PR 1, merge order only (the branch is built on `perf/round-2`). Split reason: user-directed stack level (KTD1, KTD2).

### U2. Nitro UI 0.6.0

**Goal:** move every `nitro-ui-*` package to 0.6.0, with Flyck's patches rebased.
**Requirements:** R4, R5.
**Dependencies:** U1.
**Files:** root `package.json` (`patchedDependencies`), every `packages/**/package.json` that pins `nitro-ui-*` 0.4.0, `patches/nitro-ui-*@0.4.0.patch` → `@0.6.0.patch`, `packages/ui/src/List.tsx` and its test stub, chat-bench and list-bench callers of `createListDataSource`, `packages/telemetry` source-map handling, `bun.lock`, regenerated nitrogen output.
**Approach:**
1. Bump the pins and `bun install`.
2. Rebase each patch by re-applying it to the 0.6.0 sources and regenerating it (KTD5). Drop the `-bundler` patch. Drop any `[flyck patch]` part upstream now ships, and record which.
3. Replace `createListDataSource` with `new ListDataSource` (#991).
4. Move `@flyck/telemetry` to upstream's composed release map.
5. Recheck the React Compiler plugin exclusions under #1356.
6. Record every dropped patch part in the PR body. `docs/upstream-watch.md` stays with U8 (KTD7).
**Test scenarios:**
- `bun run build`, `typecheck`, `lint` and all package tests pass.
- The telemetry source-map test resolves a release stack frame from the composed map.
- The List data-source tests pass with `new ListDataSource`.
- Local device runs of the chat-bench harness suites (theme, styling, navigation, List) pass on one iOS simulator and one Android emulator.
**Verification:** the full `bun run check`, local harness suites on both platforms, then the orchestrator's manual CI dispatch on the branch.

### U3. Low-risk dependency bumps

**Goal:** take the audit's "upgrade now" and "low-risk" bumps.
**Requirements:** R6.
**Dependencies:** U2.
**Files:** the `package.json` files pinning `@tanstack/router-core` and TanStack DB, `bun.lock`.
**Approach:** `@tanstack/router-core` → 1.172.x. TanStack DB → rc.1.8 with `db-sqlite-persistence-core`. Confirm Flyck never calls `.limit(Infinity)`.
**Test scenarios:**
- Router and DB package tests pass.
- `packages/type-tests` passes.
**Verification:** `bun run check`.

### PR 3: perf/styling-native → perf/nitro-ui-0.6

Waits on: PR 2, needed before start (built on 0.6.0 sources). Split reason: user-directed level-3 branch (KTD1).

### U4. Styling performance and native colours on 0.6.0

**Goal:** port the Tailwind/StyleX work and the native colour pairs and pressed style onto 0.6.0.
**Requirements:** R7, R8, R2.
**Dependencies:** U2.
**Files:** `packages/style/**`, `patches/nitro-ui-renderer@0.6.0.patch`, `packages/examples/chat-bench/__tests__/lab/native-colors.harness.tsx`, `docs/research/styling-benchmark.md`, `docs/research/styling-rerenders.md`, regenerated nitrogen headers.
**Approach:**
1. Cherry-pick the style-benchmark commits (branch `worktree-agent-a7deb6fce9f91a1e2`) and the native-colour commits (branch `worktree-agent-a2ac1e712f8a7ce7a`, own commits only).
2. Re-apply the renderer changes to the 0.6.0 sources and regenerate the patch (KTD5).
3. Move the `docs/upstream-watch.md` rows to U8 (KTD7).
**Test scenarios:**
- `packages/style` tests, including the render-count table, pass.
- The native-colours harness passes on one iOS simulator and one Android emulator: scheme flip, pushed screen, back.
- The existing `styling` and `theme` harness suites pass on both.
- `packages/style/bench` runs and the folding cases still produce constants.
**Verification:** package tests, typecheck, and local harness suites on both platforms.

### PR 4: perf/list-round-4 → perf/nitro-ui-0.6

Waits on: PR 2, needed before start. PR 3, merge order only (renderer patch, KTD7). Split reason: user-directed level-3 branch (KTD1).

### U5. List round four on 0.6.0, with fair baselines

**Goal:** port the round-four List changes onto 0.6.0 and move the comparison apps to current releases.
**Requirements:** R2, R11.
**Dependencies:** U2.
**Files:** `packages/ui/src/List*`, `packages/ui/{ios,android}` List sources, `patches/nitro-ui-renderer@0.6.0.patch`, `packages/examples/list-bench-{flyck,flashlist,legendlist}/**`.
**Approach:**
1. Cherry-pick the list agent's own commits.
2. Re-apply its renderer changes on 0.6.0, after rebasing onto the merged styling patch when PR 3 lands first.
3. Bump the FlashList and Legend List apps to React Native 0.89 and the latest list releases (KTD8).
**Test scenarios:**
- `packages/ui` List tests pass.
- The chat-bench List device suites pass, including the two regressions from round three: a row moving under the finger when a message arrives, and slow anchor jumps.
- All three bench apps build in Release on iOS and Android.
**Verification:** package tests and the local device suites.

### U6. Combined multi-device list benchmark

**Goal:** publish one benchmark of 0.6.0 plus round four, against FlashList v2 and Legend List.
**Requirements:** R11.
**Dependencies:** U5.
**Files:** `scripts/run-list-bench.ts` (only if it needs a device-pool option), `docs/research/list-benchmark.md`, `docs/research/list-benchmark-v4-{ios,android}.jsonl`.
**Approach:**
1. Create the device pool (KTD6) and drive it through the T3 device tools.
2. Run `scripts/run-list-bench.ts` once per device in parallel, every list on every device, interleaved, for at least 6 runs per list per scenario.
3. Write the "Fourth round" section: before (round three, 0.4.0) → after medians with min–max, and which list wins where.
**Test expectation:** none — this is a measurement; its proof is the published jsonl and the table.
**Verification:** each jsonl row names its device. The orchestrator reads the spread, and if one device stands out it reruns that device.

### PR 5: perf/framework-renders → perf/nitro-ui-0.6

Waits on: PR 2, needed before start. Split reason: user-directed level-3 branch (KTD1).

### U7. Framework re-renders and tree shaking on 0.6.0

**Goal:** port the framework fixes, and drop the drawer navigator from apps that do not use it.
**Requirements:** R9, R2.
**Dependencies:** U2.
**Files:** `packages/flyck/src/router/Matches.tsx`, `packages/flyck/src/native/{navigators,drawer}.tsx`, `packages/flyck/src/state/network.ts`, `packages/flyck/src/entry/index.tsx`, `packages/flyck/src/plugin/virtualEntry.ts`, `packages/ui/src/toast/ToastHost.tsx`, their tests, `scripts/bundle-composition.ts`, `docs/research/framework-perf.md`.
**Approach:**
1. Cherry-pick branch `worktree-agent-a08e49bf219aa8f17`.
2. Add drawer tree-shaking the same way the offline queue was done: the plugin's virtual entry installs the drawer only when the route tree uses it.
3. Re-measure bundle sizes on 0.6.0.
**Test scenarios:**
- `renderCount.test.tsx`, `navigatorRenders.test.tsx` and the ToastHost case pass.
- An app with no drawer route has no drawer module in its bundle (bundle-composition check).
- An app with a drawer route still opens the drawer (existing drawer tests).
**Verification:** flyck and ui tests, plus `scripts/bundle-composition.ts` for hello-world and chat-bench.

### PR 6: docs/round-2-audit → perf/nitro-ui-0.6

Waits on: PR 2, needed before start (documents 0.6.0 APIs). Split reason: user-directed level-3 branch (KTD1).

### U8. Docs and audits on 0.6.0

**Goal:** ship the docs audit, the dependency audit and the small fixes, updated for 0.6.0.
**Requirements:** R10.
**Dependencies:** U2.
**Files:** `apps/docs/content/docs/**`, package READMEs, `docs/solutions/**`, `docs/research/dependency-perf-audit.md`, `docs/upstream-watch.md`, `packages/flyck/src/cli/release.ts`, `packages/devtools/src/plugin/panel/main.ts`, `packages/flyck/src/{native/inspection,a11y/audit}.ts`, `packages/create-flyck/template/README.md`, `packages/create-flyck/src/create.test.ts`.
**Approach:**
1. Cherry-pick the docs-audit commits and the orchestrator's fix commits from `perf/round-2-integration`.
2. Update the docs that 0.6.0 changes: `docs/upstream-watch.md`'s state line and the patches U2 dropped (from PR 2's body), Nitro UI version mentions, `upstream-patches.mdx`, `alpha-status.mdx`, and `nitro-ui-compatibility.mdx` regenerated.
3. Add the styling branch's upstream-candidate rows (KTD7) and the CI trigger to the CI/testing docs.
**Test scenarios:**
- The docs site builds and its lint and tests pass.
- `create-flyck` tests pass with the new README expectation.
- `flyck release --help` lists `--report-size` once.
**Verification:** `bunx turbo run build test --filter=@flyck/docs`, `bunx vp lint apps/docs`, package tests.

## Verification Contract

- Per branch: `bun run build`, `bun run generate:examples`, `bun run lint`, `bunx turbo run typecheck`, `bun run test:scripts && bunx turbo run test`, `bun run format:check`.
- Native-touching branches (U2, U4, U5): local Release builds and the chat-bench harness suites on one iOS simulator and one Android emulator, using the T3 device tools.
- Before PR 2 is marked ready: a manual CI dispatch on `perf/nitro-ui-0.6` with `platform=both` passes.
- R11 exit criterion: the published table has at least 6 runs per list per scenario per platform, with min–max ranges.

## Definition of Done

- Six PRs open with the bases from KTD1, each linked, with CI's `gate` passing and `minimal-app` skipped on PRs.
- PR 2's manual native CI run passes.
- The combined benchmark is published in PR 4.
- Every PR body lists its verification and its residual findings.
- No dead-end or experimental code is left in any diff. The source agent branches stay until their PRs merge.
