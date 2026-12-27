---
title: TLA Bug Hunt Fixes - Plan
type: fix
date: 2026-12-26
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# TLA Bug Hunt Fixes - Plan

## Goal Capsule

- **Objective:** Apps built on Flyck no longer hit the 46 defects the model-checking hunt confirmed on `main` at `1f5340c6`: a signed-out or refunded user stays signed out and unentitled, a cancelled recording or write is never sent, navigation and styling behave as their docs state, and the CLI and build tooling keep the app's files and resolution intact.
- **Means:** Eight implementation units with disjoint file ownership, each fixing a family of related bugs test-first and landing as its own commit series on one branch (KTD1, KTD2).
- **Authority:** The rule each bug breaks is the code's own JSDoc, docs or tests, cited per bug in its unit. Where a draft patch and a cited rule disagree, the rule wins.
- **Execution profile:** One pull request. Units have no ordering dependency and may be built in parallel by up to four lanes that share the PR's one checkout (KTD1). Security-relevant units get a security review in addition to code review (R7).
- **Stop conditions:** Stop and report instead of improvising when a fix requires native iOS or Android changes, when a fix needs a decision listed under Open Questions, when a regression test cannot be made to fail on unfixed code, or when an existing test encodes the buggy behaviour as intended.
- **Finishing:** The executor delivers committed, verified units. Opening the PR, the combined checks on integrated `main`, and the merge decision follow the repository's process in `AGENTS.md`.

---

## Product Contract

### Summary

Fix all 46 confirmed bugs and one JSDoc defect, each with a regression test that fails on today's code and passes after the fix. Behaviour outside the cited rules stays unchanged, and the open owner decisions stay untouched.

### Problem Frame

A model-checking pass over the whole repository (TLA-ts models plus real-code replays) confirmed 46 defects where code breaks a rule its own docs, JSDoc or tests state. Three are high severity and touch credentials, payments and the microphone. The defects cluster into a few recurring shapes: an `await` followed by an unguarded state write, a plain object used as a dictionary keyed by outside names, a listener loop with no error containment, and two code paths that normalise the same value differently.

Draft patches exist for most bugs but were only checked against scratch copies of single files. None has run against the repository's test suites, and several are untested or known to be partial.

### Requirements

**Correctness**

- R1. Each of the 46 bugs (stable IDs #1–#46, listed in its owning unit) behaves as the rule cited for it states.
- R2. The `WorkerErrorCode` JSDoc in `packages/tasks/src/workers.ts` describes what the code and its test do: non-plain job output maps to `failed`, and `invalid-message` covers non-plain input and a non-JSON native result envelope.
- R3. Behaviour not covered by a cited rule is unchanged, and every existing test in an affected package still passes.

**Proof**

- R4. Each bug has at least one regression test in the repository that fails on the code at `1f5340c6` and passes with the fix.
- R5. Each fix is traceable: its commit and the PR body name the bug ID it closes.

**Boundaries**

- R6. No native iOS or Android source changes.
- R7. The security-relevant fixes receive a security review before the PR is opened: #37, #38, #39, #16, #13, #17, #20, #36 and #46.
- R8. Each published package a unit changes gets a changeset entry in that unit (KTD9).

### Scope Boundaries

- The 46 bugs and the JSDoc defect are the whole of the work. A second bug noticed while fixing is recorded, not fixed, unless it is the same defect in the same function (for example `seek` and `seekToFraction` beside `play` in #17).
- The MCP read race (#20) is mitigated, not eliminated. Hard links to outside files and the directory-listing race are not addressed. A complete fix needs path resolution the operating system performs one component at a time, which `node:fs` does not expose. Evidence that would change this: a supported Node API for beneath-root resolution.
- A repo-wide refactor to a shared "safe dictionary" helper is not built. Each prototype-name bug is fixed where it occurs (KTD5). Evidence that would change this: a fourth package needing the same guard after this work.

#### Deferred to Follow-Up Work

These were found by the hunt but are unconfirmed or need an owner decision. They are not planned work here.

- Telemetry resends an event after going offline mid-send (`packages/telemetry/src/queue.ts`).
- The Sentry adapter does not re-check consent between events in a batch.
- The devtools tap-pick result carries into the next panel session.
- DatePicker `min`/`max` on Android time and datetime modes.
- Unconfirmed leads: the Better Auth cookie jar writing outside the session queue, `lockRoute` compared with a trailing slash, PO references containing spaces, block-bodied route option functions in i18n extraction, `withAppLinks` taking ownership of a user's existing domain, the devtools database guard's two-microtask gap, Live Activity listener error containment, and `sharedStyles()` state across sequential builds.

### Open Questions

None of these blocks implementation. Each is a gate on a later decision by the owner.

- **Splash minimum for video intros (#2).** The plan implements the documented reading: `minDurationMs` applies to video intros as well. The JSDoc on `IntroTiming.minDurationMs` adds "an image intro is done after it", which can be read as image-only. If the owner intended image-only, the fix becomes a docs clarification and the code change is reverted.
- **Telemetry at-most-once delivery.** Deferred above until the owner decides.
- **Consent re-grant semantics for Sentry.** Deferred above until the owner decides.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **One pull request, eight units, up to four parallel lanes sharing the PR's one checkout.** `AGENTS.md` allows shared workers with disjoint file ownership and gives a PR exactly one linked worktree, so the lanes share that single checkout rather than taking one worktree each. Nothing in the project's instructions requires a part of this work to ship alone, to be reviewed per PR by a person, or to deploy before the rest, so a split would only multiply CI and rebase rounds. Ownership is by file, not by package, because `packages/flyck` is touched by four units. Lanes edit only their own files; staging and committing are serialised by path so two lanes never share a commit.
- KTD2. **Regression test first, ported from the recorded replay.** For each bug the executor writes the failing test from the recorded failing steps before touching the fix. The replay scripts and draft patches live in a temporary directory outside the repository; the first step of each unit copies what it needs into in-repo tests, and nothing after that step depends on the temporary directory surviving. If the directory is already gone, the failing steps recorded in each unit below are sufficient.
- KTD3. **Draft patches are starting points.** Each unit records whether a draft was verified on a scratch copy, untested, or partial. A draft is adopted only after the unit's own test and the package's existing tests pass with it.
- KTD4. **Auth: order the vault around a generation counter and a vault-level mutex.** A wipe bumps the generation and opens the vault empty before its deletes. `unlock` discards a native read that started before the current generation. `set`, `delete`, `wipe` and `protect` run under one vault mutex, and `protect` waits for an unlock outside that mutex so a locked sign-out never queues behind a prompt. Sign-out cancels a deferred lock and holds off new locks until it settles. Two smaller designs were model-checked and fail: "do not reopen a vault that is not locked", and a generation bumped at the end of the wipe.
- KTD5. **Prototype-safe dictionaries, fixed where they occur.** Lookups into objects keyed by outside names use an own-property check. Tables the code builds itself are created without a prototype. Before a null-prototype object crosses a module boundary, its consumers are checked for calls to inherited methods.
- KTD6. **Stale-completion guards reuse what each module already has.** The recorder's `finish` uses the existing `attempt` generation that `start` already checks. The player compares the load it awaited with the current load. Bluetooth `connect` records a drop seen during the await and rejects.
- KTD7. **Layout matching follows the router's case sensitivity (#35).** The outlet layout matcher compares case-insensitively unless `caseSensitive` is set, and the router passes that option through. Both `outletLayout.ts` and the `createRouter.ts` call site belong to U4 so the two halves land together. The draft applies a route's `caseSensitive` to its whole path, where router-core applies it per segment; the difference only shows when a parent and child disagree, and the test must cover that case before the simpler rule is accepted.
- KTD8. **Listener errors are contained per listener and logged**, matching the existing handling in `packages/flyck/src/socket/socket.ts` and `packages/flyck/src/state/network.ts`. One listener's exception does not stop delivery, acknowledgement, or queue bookkeeping.
- KTD9. **One changeset file per unit, patch level, distinct file names.** `.changeset/` holds topic-named files in prerelease (`alpha`) mode with all published packages in one fixed group, so separate files from parallel lanes never collide. Changes under `scripts/` are to the private workspace root and get none.
- KTD10. **Incoming hrefs that collapse to a `//` or `/\` prefix are refused (#36)**, applying the same rule `packages/flyck/src/linking/safeRedirect.ts` documents. `stripPrefix` keeps its current contract.
- KTD11. **`var()` fallback (#11) is fixed with cycle handling, not the draft's one-line retry.** The draft is correct for the acyclic case and is known to mis-handle cyclic definitions. Cyclic custom properties resolve to invalid today and must keep doing so.
- KTD12. **Popped-screen options (#15) are retained per native route, not per stack generation.** The draft keys a `WeakMap` on the native route's params object. Whether that object is stable for the life of a native screen is verified during implementation (see Deferred Implementation Notes).

### High-Level Technical Design

Units and lanes. Arrows show only what must be true before the PR is opened; units do not wait on each other.

```mermaid
flowchart TB
  subgraph LA[Lane A: credentials and entitlements]
    U1[U1 Auth vault and session]
    U2[U2 Purchases, flags, permissions]
  end
  subgraph LB[Lane B: stale completions and listeners]
    U3[U3 Device audio and Bluetooth]
    U5[U5 Runtime state and listeners]
  end
  subgraph LC[Lane C: navigation and presentation]
    U4[U4 Router and navigation]
    U6[U6 Style, UI, image]
  end
  subgraph LD[Lane D: tooling]
    U7[U7 CLI and MCP]
    U8[U8 Build plugin, release scripts, devtools, i18n]
  end
  LA --> SR[Security review]
  LB --> SR
  LC --> SR
  LD --> SR
  SR --> PR[One pull request]
```

Vault ordering for #37 under KTD4, sign-out racing an in-flight unlock:

```mermaid
sequenceDiagram
  participant UI as Lock screen
  participant V as Vault
  participant N as Native secure store
  UI->>V: unlock()
  V->>N: getProtected (generation g)
  UI->>V: signOut -> wipe()
  V->>V: generation g+1, open empty
  V->>N: delete protected, delete plain
  N-->>V: read returns old tokens
  V->>V: started at g, now g+1: discard
  V-->>UI: unlock resolves without credentials
```

### Assumptions

- One PR is acceptable for a change of this size. The repository states no per-PR size limit or human-review rule.
- All 46 fixes are patch-level and need no migration or public API removal.
- Adding an optional `cancelLock` method to the `CredentialVault` interface is acceptable. The interface is exported from `packages/auth/src/vault.ts`; whether it is part of the package's public surface is checked in U1.
- For #19, accepting quoted string-literal keys applies to every route option key the extractor already recognises (`screenOptions`, `tab`, `screen`, `headerSearch`, `placeholder`), not only `screenOptions`.
- The unconfirmed prototype-name lookup in `packages/flyck/src/extensions/registry.ts` is fixed in U5 only if a test reproduces it; otherwise it is recorded as not reproduced.
- The `flyck` package's JavaScript size gate on `main` has headroom for these fixes. The gate runs only on integrated `main`.

### Deferred Implementation Notes

- #15: whether the native route's params object keeps its identity across outlet updates, which decides between the `WeakMap` owner in the draft and a key derived from the native screen key.
- #35: whether router-core exposes the effective `caseSensitive` per route at the point `deriveOutletLayout` runs, or only the router-level option.
- #20: `lstat` after open compares device and inode; behaviour on file systems that reuse inodes quickly is accepted as best effort.
- #27: how far beyond function parameters the shadowing check must go (block declarations, catch parameters) to satisfy the JSDoc. Start with parameters, extend only as the tests require.
- #43: whether the `packages/permissions` test configuration picks up a new `src/usePermission.test.tsx`, or the hook test belongs under `packages/permissions/test/` with its existing setup file.
- #20: which seam the deterministic interleaving test uses to swap the parent folder between resolve and open, without adding a production-only hook.
- Exact helper names and where shared test stubs live in each package.

---

## Implementation Units

### U1. Auth vault and session adapter races

- **Goal:** After `signOut()` resolves, no credential of the signed-out user is stored or readable, whatever unlock, protect or refresh was in flight, and a sign-out never waits for an unlock.
- **Requirements:** R1 (#37, #38, #39), R3, R4, R5, R7, R8.
- **Dependencies:** None.
- **Files:**
  - `packages/auth/src/vault.ts`
  - `packages/auth/src/adapter-session.ts`
  - `packages/auth/src/vault.test.ts`
  - `packages/auth/src/adapter-session.test.ts`
  - `packages/auth/src/biometric.test.ts`
  - `.changeset/auth-sign-out-races.md`
- **Approach:** Implement KTD4. Bugs and their rules:
  - #37 `vault.ts` `unlock` and `wipe`. Rule: `adapter-session.ts` header, "Mutations are serialized so a refresh cannot restore credentials after logout", and the test "serializes logout after refresh so credentials cannot be resurrected". Draft: verified on a scratch copy against seven replays and twelve existing tests; not type-checked.
  - #38 `vault.ts` `protect`. Rule: `vault.ts` JSDoc, protect "Moves the stored credentials … and deletes the old copy"; `native.ts` JSDoc, a write "never loses the value (such as a rotated refresh token)". Draft: verified on a scratch copy.
  - #39 `adapter-session.ts` `signOut`. Rule: its own comment, signing out from the lock screen means "the local session ends anyway". Draft: verified on a scratch copy.
- **Execution note:** Write the seven interleaving tests first using pausable secure-store and biometrics fakes, so each test controls when a native continuation runs. The package's `mockBiometrics()` is the starting point.
- **Patterns to follow:** The `attempt` generation already used in `packages/device/audio/src/recorder.ts`; the existing serial queue in `adapter-session.ts`; test style of `packages/auth/src/vault.test.ts`.
- **Test scenarios:**
  - #37: locked session, unlock's native read returns but its continuation is paused, `signOut()` resolves, continuation runs. Expect `getToken()` null, `getSession()` null, store empty.
  - #37 through `createAuth`: same steps, then a `getToken()` from a loader, then a fresh `createAuth`. Expect state `signedOut` in both and no refresh request sent.
  - #37 wipe window: unlock and a refresh land after the protected item is deleted and before the vault opens empty. Expect nothing stored when `signOut()` resolves.
  - #38 lock turned on during sign-out: `protect(on)` has read the plain item, `signOut()` resolves, `protect` resumes. Expect no protected item and no session.
  - #38 lock turned off during sign-out: `protect(null)` is writing the plain copy while `signOut()` runs. Expect no plain token item afterwards.
  - #38 lock turned on during refresh: `protect(on)` has read `refresh-0`, a refresh stores `refresh-1`, `protect` resumes. Expect the stored refresh token to be `refresh-1`.
  - #39: a hold is waiting on the network, the app locks (deferred), `signOut()` is called, the hold ends. Expect `signOut()` to resolve and tokens to be deleted without an unlock.
  - Unchanged behaviour: an unlock during a hold keeps the vault open; an offline cold start keeps the session; a failed remote logout still signs out locally.
- **Verification:** All new scenarios fail on unfixed code and pass after; every existing test in `packages/auth` passes; the package type-checks.

### U2. Purchases, flags and permissions

- **Goal:** A revoked purchase is never entitled, a flag or variant with any name behaves like any other, and a permission hook shows the latest answer.
- **Requirements:** R1 (#16, #40, #41, #42, #43), R3, R4, R5, R7 (#16), R8.
- **Dependencies:** None.
- **Files:**
  - `packages/purchases/src/core.ts`, `packages/purchases/src/core.test.ts`
  - `packages/flags/src/store.ts`, `packages/flags/src/route.ts`, `packages/flags/src/adapters.ts`, `packages/flags/src/flags.test.tsx`
  - `packages/permissions/src/usePermission.ts`, `packages/permissions/src/usePermission.test.tsx` (new)
  - `.changeset/entitlement-flags-permission-fixes.md`
- **Approach:**

  | Bug | Where | Rule | Fix direction | Draft |
  |---|---|---|---|---|
  | #16 | `core.ts` `apply` | Header: "Store ownership is the source of truth"; test "removes revoked ownership on refresh" | Decide revoked or expired from the store's transaction before asking the backend, so a verify failure cannot restore a grant the store has withdrawn | Verified by replay on a scratch copy |
  | #40 | `store.ts` `defaultOf`, `accepted`, `sanitize`, reset | "an undeclared flag is off"; a successful fetch replaces and saves values | KTD5 | Verified on a scratch copy |
  | #41 | `route.ts` `withVariant` | Comment: a variant with no screen falls back to `component` | Own-property check on `variant.components` | Verified on a scratch copy |
  | #42 | `adapters.ts` GrowthBook | Adapter test: keeps each feature's evaluated value | Build the result without a prototype | Verified on a scratch copy |
  | #43 | `usePermission.ts` | JSDoc: `request` updates `status` with its answer | A revision counter so a check that started before a request cannot overwrite its answer | Verified on a scratch copy |

- **Patterns to follow:** `packages/flags/src/flags.test.tsx` for hook tests with `react-test-renderer` (already a dev dependency of both packages); `packages/purchases/src/core.test.ts` for adapter fakes.
- **Test scenarios:**
  - #16: verified lifetime purchase, then the store reports `revoked: true` with a re-signed receipt and the verify call rejects. Expect `refresh()` to reject and `entitled("pro")` false.
  - #16: same with the cached verdict older than its one-hour lifetime and an unchanged receipt. Expect false.
  - #16: an expired subscription with the backend unreachable. Expect false.
  - #16 unchanged: a still-owned purchase with the backend unreachable keeps its grant.
  - #40: `get("toString")` on an undeclared flag returns `false`.
  - #40: fetching `{ ordinary: true, constructor: "green" }` updates `ordinary`, keeps `constructor`, and saves the snapshot.
  - #40: a flag declared `{ constructor: true }` reads `true`.
  - #41: an assigned variant named `constructor` with no screen renders the fallback component and reports no exposure.
  - #42: a GrowthBook response with feature `__proto__` set to `true` and to `false` keeps the key with its value.
  - #43: mount with a pending check, `request()` resolves `granted`, the old check resolves `undetermined`. Expect `granted`.
  - #43 unchanged: a check started after the request still updates the status.
- **Verification:** New scenarios fail before and pass after; existing tests in the three packages pass; each package type-checks.

### U3. Device audio and Bluetooth stale completions

- **Goal:** A recording, player or Bluetooth link never acts on a completion that belongs to an operation the caller already cancelled, disposed or lost.
- **Requirements:** R1 (#13, #17, #18), R3, R4, R5, R7 (#13, #17), R8.
- **Dependencies:** None.
- **Files:**
  - `packages/device/audio/src/recorder.ts`
  - `packages/device/audio/src/player.ts`
  - `packages/device/bluetooth/src/index.ts`
  - `packages/device/test/audio.test.ts`
  - `packages/device/test/bluetooth.test.ts`
  - `.changeset/device-stale-completions.md`
- **Approach:** Implement KTD6.
  - #13 `recorder.ts` `finish` and `send`. Rule: `onCancel` and `cancel()` JSDoc (the recording ends with its file deleted); test at `audio.test.ts` stating the native recorder must not stay live behind an idle JS state. A stale stop discards its finished file and returns nothing; the waveform is captured before stopping. Draft: verified on a scratch copy.
  - #17 `player.ts` `play`, `seek`, `seekToFraction`. Rule: comment "Disposed while loading: there is nothing to play" and the dispose-during-load test. Draft: verified on a scratch copy.
  - #18 `bluetooth/src/index.ts` `connect`. Rule: JSDoc that a down connection rejects methods with `not-connected`. Draft: verified on a scratch copy.
- **Patterns to follow:** The `attempt` and `settling` handling in `recorder.ts` `start`; the fake native recorder seam (`setAudioNatives`) used by `audio.test.ts`.
- **Test scenarios:**
  - #13: `send()` with the native stop pending, `cancel()`, stop resolves. Expect only the cancel event; `onStop` and `onSend` not called; the file discarded.
  - #13: `stop()` pending, `cancel()`, `start()` a new recording, old stop resolves. Expect JS state `recording`, matching native, and a later `cancel()` to stop the native recorder.
  - #13: a stale stop that rejects does not clear or fail the new recording.
  - #17: `play()` with load one pending, `dispose()`, `load()` again, load one resolves. Expect no `play` on the second native player and state `loading`.
  - #17: the same ordering for `seek` and `seekToFraction`.
  - #18: native resolves connect, then fires the disconnect callback before the continuation runs. Expect `connect` to reject as disconnected and no native read to be possible.
  - #18 unchanged: a link that drops after connect resolves still reports through `onDisconnect` once.
- **Verification:** New scenarios fail before and pass after; `packages/device` tests pass; the package type-checks. Device behaviour is not exercised.

### U4. Router and navigation

- **Goal:** Blockers, outlet placement, incoming links, header search and popped screens agree with the route the router actually resolves.
- **Requirements:** R1 (#34, #35, #36, #14, #15), R3, R4, R5, R7 (#36), R8.
- **Dependencies:** None.
- **Files:**
  - `packages/flyck/src/history/outletHistory.ts`, `packages/flyck/src/history/outletHistory.test.ts`
  - `packages/flyck/src/history/outletLayout.ts`, `packages/flyck/src/history/outletLayout.test.ts`
  - `packages/flyck/src/router/createRouter.ts`, `packages/flyck/src/router/router.test.tsx`
  - `packages/flyck/src/linking/linking.test.ts`
  - `packages/flyck/src/native/headerSearch.ts`, `packages/flyck/src/native/headerSearch.test.ts`
  - `packages/flyck/src/native/screenView.ts`, `packages/flyck/src/native/screenView.test.ts`
  - `packages/flyck/src/native/OutletStack.tsx`
  - `.changeset/navigation-consistency-fixes.md`
- **Approach:**

  | Bug | Where | Rule | Fix direction | Draft |
  |---|---|---|---|---|
  | #34 | `outletHistory.ts` `below` | JSDoc: returns the entry "which a back of that many shows"; existing test in `outletHistory.test.ts` | `below` walks the stacks the same way `pop` does, including the tab-root fall-through and closing a modal over tabs | Verified: 38 existing tests pass on the patched copy |
  | #35 | `outletLayout.ts` `matchPath`, `createRouter.ts` call site | `caseSensitive` defaults to `false` in the router options reference | KTD7 | Layout half verified; `createRouter.ts` half not verified |
  | #36 | `createRouter.ts` incoming-href resolution | `resolveIncomingUrl` JSDoc: returns the app href `openUrl` would open; `safeRedirect.ts` documents the `//` re-check | KTD10 | Verified by replay; repo's `linking.test.ts` not run against it |
  | #14 | `headerSearch.ts` `writeSearch` | Its comment: merges into "the latest location's search" | Use the same slash-trimmed comparison as `isCurrentScreen` | Verified on a scratch copy |
  | #15 | `screenView.ts` `createEntryFinder`, `OutletStack.tsx` | JSDoc: a popped screen "keeps the entry it last had" until native pops it | KTD12 | Verified on a scratch copy; owner identity unverified |

- **Patterns to follow:** `trimSlash` and `isCurrentScreen` in `headerSearch.ts`; the stack fixtures in `outletHistory.test.ts`; `packages/flyck/src/linking/safeRedirect.ts` for the refusal rule.
- **Test scenarios:**
  - #34: back at a tab's root. Expect the blocker's destination to equal the landed location (`/`), not the tab.
  - #34: back from a modal over tabs. Expect the destination to be the focused tab's top entry.
  - #34: `go(-2)` from a tab's second screen. Expect destination and landing to match.
  - #34 integration with the real router: a guard that allows only destinations under `/feed` blocks a back that would land on `/`.
  - #35: navigating to `/FEED/2` places the screen in the feed tab's outlet.
  - #35: `/feed/COMPOSE` keeps modal presentation.
  - #35: `openUrl("myapp://Feed/7")` lands in the feed tab.
  - #35: with `caseSensitive: true`, mixed-case paths do not match the lowercase layout; a parent and child that set different values behave as router-core does.
  - #36: `myapp://.//evil.com/x`, `myapp://x/..//evil.com/x` and the app path `/.//evil.com/x` are refused by `openUrl` and `resolveIncomingUrl`.
  - #36 unchanged: `myapp://x` resolves to `/x`.
  - #14: index route at `/search?q=milk&in=title`, type text (debounce pending), pick scope `body`, let the debounce fire. Expect `q=egg&in=body`.
  - #15: show a sheet, pop it, update the remaining root entry. Expect the finder to still return the sheet's entry.
  - #15: pop a screen, then navigate elsewhere before native removes it. Expect its options to be retained.
  - #15: after the native route is released, its entry is not retained.
- **Verification:** New scenarios fail before and pass after; `packages/flyck` router, history, linking and native tests pass; `packages/flyck` type-checks. The visible sheet symptom on Android is not exercised.

### U5. Runtime state and listeners

- **Goal:** Cancelled writes stay cancelled, and one failing or duplicate listener never costs another listener its event.
- **Requirements:** R1 (#44, #45, #2, #22, #1, #23, #24), R2, R3, R4, R5, R8.
- **Dependencies:** None.
- **Files:**
  - `packages/flyck/src/state/sync.ts`, `packages/flyck/src/state/sync-durability.test.ts`
  - `packages/flyck/src/toast/queue.ts`, `packages/flyck/src/toast/queue.test.ts`
  - `packages/flyck/src/splash/latch.ts`, `packages/flyck/src/splash/latch.test.ts`
  - `packages/flyck/src/kit/perf.ts`, `packages/flyck/src/kit/perf.test.ts`
  - `packages/flyck/src/extensions/registry.ts`, `packages/flyck/src/extensions/registry.test.ts`
  - `packages/tasks/src/transfers.ts`, `packages/tasks/src/native.test.ts`, `packages/tasks/src/workers.ts`
  - `packages/share/src/index.ts`, `packages/share/src/share.test.ts`
  - `packages/spotlight/src/connect.ts`, `packages/spotlight/src/spotlight.test.ts`
  - `.changeset/runtime-listener-and-cancel-fixes.md`
- **Approach:**

  | Bug | Where | Rule | Fix direction | Draft |
  |---|---|---|---|---|
  | #44 | `sync.ts` `cancelOfflineMutation` | JSDoc: "no attempt of it starts after this returns"; cancel by ID "still works once Query has garbage-collected" | Track offline mutations removed from the cache while pending, so cancel-by-ID can mark their retryer cancelled | Verified on a scratch copy; repo suites not run |
  | #45 | `queue.ts` `reveal` | JSDoc: `visible` and the store are "the toasts on screen" | KTD8 around `onShow` | Verified on a scratch copy |
  | #2 | `latch.ts` | `minDurationMs`: "How long the intro shows at least" | Track "video ended" and "minimum elapsed" separately; the maximum and a failed intro still override | Verified on a scratch copy, five side cases |
  | #22 | `perf.ts` `installFetchProfiler` | JSDoc: "Releasing the last restores the original" | One install record per target | Verified on a scratch copy |
  | #1 | `transfers.ts` `deliver` and early replay | Test: "delivers each result to every onComplete listener until it unsubscribes" | KTD8; a throwing listener during early replay still returns the unsubscribe function and keeps replaying | Verified on a scratch copy |
  | #23 | `share/src/index.ts` `onIncomingShare` | JSDoc: calls `listener` each time; returns a function that stops it | Fan out from one native callback; a stop removes only its own registration | Verified on a scratch copy |
  | #24 | `spotlight/src/connect.ts` `indexEntries` | Indexes entries once each; a failed write must not report success | Keep the pending promise with the cache entry so duplicates await it; failure cleanup removes only its own record | Verified on a scratch copy |

  The `registry.ts` lookup is handled per the Assumptions entry. R2 is a comment-only edit in `workers.ts`.
- **Patterns to follow:** Listener error handling in `packages/flyck/src/socket/socket.ts`; the fake clock tests in `latch.test.ts`; the Query client setup in `sync-durability.test.ts`.
- **Test scenarios:**
  - #44: a write fails once and backs off, its mutation is removed from the cache, `cancelOfflineMutation(client, id)` returns, the timer fires. Expect one send and a `CancelledWriteError`.
  - #44 unchanged: cancel by object during backoff, and cancel by ID of a terminally failed write, behave as today.
  - #45: `onShow` throws while showing. Expect subscribers to see the toast as visible and the caller to receive its ID.
  - #45: `onShow` throws while a dismiss reveals the next toast. Expect queue and subscribers to agree on the visible toast and no uncaught error from the duration timer.
  - #2: `until: "ended"` with `minDurationMs: 800`, load settles, video ends at 200 ms. Expect no fade before 800 ms.
  - #2 unchanged: video ending after the minimum fades at once; an image intro honours the minimum; the maximum overrides the minimum; a failed intro bypasses it; a video with no minimum fades on end.
  - #22: install A, install B, install A again, release all three. Expect `A.fetch` and `B.fetch` to be the originals and each call recorded once while held.
  - #1: two listeners, the first throws. Expect the second to receive the result and native to be acknowledged.
  - #1: a listener throws during early-result replay. Expect remaining results to be replayed and `onComplete` to return its unsubscribe function.
  - #23: two subscriptions both receive a share; stopping the first leaves the second receiving; stopping both clears the native callback.
  - #24: two calls with the same entry while the native write is pending, the write rejects. Expect both calls to reject and a later call to retry.
  - #24: a failed write for an old signature does not delete a newer signature's record for the same href.
  - R2: no behavioural test. Test expectation: none for the JSDoc edit, the existing cyclic-output test already states the behaviour.
- **Verification:** New scenarios fail before and pass after; tests in `packages/flyck` (state, toast, splash, kit, extensions), `packages/tasks`, `packages/share` and `packages/spotlight` pass; `packages/devtools/src/release.test.ts`, which reads the fetch profiler, still passes.

### U6. Style, UI and image

- **Goal:** Style resolution follows CSS for the cases the docs name, and UI and image helpers honour their stated contracts for unusual names and inputs.
- **Requirements:** R1 (#9, #10, #11, #26, #12, #25, #27, #28), R3, R4, R5, R8.
- **Dependencies:** None.
- **Files:**
  - `packages/style/src/core/resolve.ts`, `packages/style/src/core/css.ts`, `packages/style/src/runtime/table.ts`
  - `packages/style/src/core/values.ts`
  - `packages/style/src/runtime/groups.ts`
  - `packages/style/src/core/fixes.test.ts`, `packages/style/src/runtime/Styled.test.tsx`
  - `packages/ui/src/frameScheduler.ts`, `packages/ui/src/frameScheduler.test.ts`
  - `packages/ui/src/plugin/stripPlatformProps.ts`, `packages/ui/src/plugin/platformUi.test.ts`
  - `packages/image/src/placeholder.ts`, `packages/image/test/placeholder.test.ts`
  - `.changeset/style-ui-image-fixes.md`
- **Approach:**

  | Bug | Where | Rule | Fix direction | Draft |
  |---|---|---|---|---|
  | #9 | `resolve.ts` `classLayers`, `css.ts` table build, `runtime/table.ts` | Comment: unknown classes are skipped as in a browser | KTD5 | Core lookup and build verified; runtime table inspected only |
  | #10 | `values.ts` `clamp()` | Documents CSS numeric evaluation including `clamp()` | CSS order: the minimum wins when bounds cross | Verified, 27 combinations |
  | #11 | `values.ts` `substituteVars` | JSDoc: replaced with the variable's value or fallback | KTD11 | Partial: acyclic only |
  | #26 | `values.ts` `splitTopLevel` | JSDoc: splits only outside parentheses and quotes | Track backslash escapes inside quotes | Verified on a scratch copy |
  | #12 | `groups.ts` `GroupStore.set` | JSDoc: descendants stay in step with their group's state | Replace the store's own entries with the current names | Verified on a scratch copy |
  | #25 | `frameScheduler.ts` `take` | `maxDelayMs`: runs "by then even over budget or under pressure" | Prefer an overdue task anywhere in the queue; otherwise keep queue order | Verified on a scratch copy |
  | #27 | `stripPlatformProps.ts` | JSDoc: an app component's own platform prop is left alone | Skip JSX whose name is shadowed by a local binding at that location | Partial: parameters only |
  | #28 | `placeholder.ts` | JSDoc: a malformed hash throws a `TypeError`, checked immediately | Validate header and expected byte length before decoding | Verified, ten valid hashes still accepted |

- **Patterns to follow:** `packages/style/src/core/fixes.test.ts` is the package's regression file; `packages/ui/src/frameScheduler.test.ts` fake clock and frame callback.
- **Test scenarios:**
  - #9: `classLayers` with `constructor`, `toString`, `__proto__` when undefined returns no layers.
  - #9: a stylesheet defining `.constructor { opacity: .5 }` compiles and resolves to that opacity.
  - #9: a runtime-registered `__proto__` class is found.
  - #10: `clamp(10px, 0px, 0px)` is `10`; ordinary ordered bounds are unchanged.
  - #10: `width: clamp(var(--min), 0px, 0px)` with `--min: 10px` resolves to width 10.
  - #11: `--x: var(--missing)` with `width: var(--x, 8px)` resolves to width 8.
  - #11: a self-cycle and a two-variable cycle with no fallback still resolve to invalid.
  - #11: a cyclic variable consumed with a fallback uses the fallback.
  - #26: `"a\",b",tail` split on comma yields the quoted string and `tail`.
  - #12: `set(["a"])` pressed, then `set(["b"])`. Expect only `b` in the store and `a` not active.
  - #12: an own group removed from the list no longer shadows an enclosing group of the same name.
  - #25: critical pressure, background A due in 2000 ms then B due at 0, one frame. Expect B to run.
  - #25 unchanged: with nothing overdue, queue order and visible-over-background priority hold.
  - #27: `import { Button }` plus a parameter named `Button`: the parameter's `android` prop survives on iOS; the imported `Button` elsewhere in the file is still stripped.
  - #28: `""`, `"AA=="` and `"AAAA"` throw `TypeError` from `decodePlaceholder` and `placeholderImage` before any native call.
  - #28 unchanged: valid hashes across square, portrait and landscape decode as before.
- **Verification:** New scenarios fail before and pass after; tests in `packages/style`, `packages/ui` and `packages/image` pass; each package type-checks.

### U7. CLI and MCP file handling

- **Goal:** Setup, doctor and the MCP reader keep app-owned files intact, report versions correctly and stay inside the project root.
- **Requirements:** R1 (#3, #4, #5, #6, #21, #20), R3, R4, R5, R7 (#20), R8.
- **Dependencies:** None.
- **Files:**
  - `packages/flyck/src/cli-kit/manifest.ts`, `packages/flyck/src/cli-kit/plist.ts`
  - `packages/flyck/src/cli/semver.ts`
  - `packages/flyck/src/cli/icon.ts`
  - `packages/flyck/src/mcp/safe.ts`
  - `packages/flyck/src/cli/setup-edges.test.ts`, `packages/flyck/src/cli/doctor-toolchain.test.ts`, `packages/flyck/src/cli/icon.test.ts`, `packages/flyck/src/mcp/project.test.ts`
  - `.changeset/cli-and-mcp-file-safety.md`
- **Approach:**

  | Bug | Where | Rule | Fix direction | Draft |
  |---|---|---|---|---|
  | #3 | `manifest.ts` `withoutManifestBlock` | JSDoc: "preserving all app-owned XML" | Cut from the line start only when the text before the marker on that line is whitespace | Verified, both layouts |
  | #4 | `semver.ts` caret | JSDoc: "npm-style range" | Pin the patch when major and minor are both zero | Verified, ten cases |
  | #5 | `semver.ts` comparator regex | JSDoc: "An unparsable comparator never matches" | Anchor the pattern; still accept prerelease and build suffixes | Verified |
  | #6 | `plist.ts` dictionary parse | Usage-string planner: "every other key stays" | KTD5 | Verified on a scratch copy |
  | #21 | `icon.ts` `remove` | CLI-kit reference: a removal "can never send one outside the app" | Stop the empty-folder walk at the root | Verified; `cli/splash.ts` shares the helper and needs no edit of its own |
  | #20 | `safe.ts` `ProjectRoot.readText` | JSDoc: "a link that leads outside is never followed" | Re-resolve after open and compare device and inode; narrow the JSDoc to what is guaranteed (see Scope Boundaries) | Verified: no leaks in 60,000 racing reads on a scratch copy; repo tests not run against it |

- **Patterns to follow:** `packages/flyck/src/cli/setup-edges.test.ts` for manifest and plist edge cases; `packages/flyck/src/mcp/project.test.ts` symlink fixtures.
- **Test scenarios:**
  - #3: the opening marker directly after `<manifest ...>` on one line. Expect the manifest element kept and only the block removed.
  - #3 unchanged: a standalone marker block is removed with its line, LF and CRLF.
  - #4: `satisfies("0.0.2", "^0.0.1")` is false; `^0.0`, `^0.1.0` and `^1.2.0` behave as before.
  - #5: `>=1garbage` matches nothing; `>=1.2.3-beta.1` and a build suffix still parse.
  - #6: a dictionary with key `__proto__` round-trips with its value, for a string and for a nested dictionary.
  - #21: a root holding only the removed file. Expect the root and its parent to remain.
  - #21 unchanged: an emptied subfolder inside the root is still removed.
  - #20: a deterministic interleaving (the parent folder swapped for an outside link between resolve and open, driven by a test seam rather than timing). Expect `undefined`, never outside content.
  - #20 unchanged: the existing outside-link and size-limit cases in `project.test.ts`.
- **Verification:** New scenarios fail before and pass after; `packages/flyck` cli, cli-kit and mcp tests pass; the package type-checks and its import-graph check passes.

### U8. Build plugin, release scripts, devtools and i18n

- **Goal:** Module resolution matches TypeScript and Node, release tooling sees every declared workspace, and devtools and i18n do not leak or drop what they promise to handle.
- **Requirements:** R1 (#8, #29, #30, #31, #7, #32, #33, #46, #19), R3, R4, R5, R7 (#46), R8.
- **Dependencies:** None.
- **Files:**
  - `packages/flyck/src/plugin/linking.ts`, `packages/flyck/src/plugin/linking.test.ts`
  - `packages/flyck/src/plugin/tsconfigPaths.ts`, `packages/flyck/src/plugin/tsconfigPaths.test.ts`, `packages/flyck/src/plugin/tsconfigPaths.oracle.test.ts`
  - `packages/flyck/src/plugin/workspaceSource.ts`, `packages/flyck/src/plugin/workspaceSource.test.ts`
  - `packages/create-flyck/src/install.ts`, `packages/create-flyck/src/install.test.ts`
  - `scripts/pack-all.ts`, `scripts/pack-all.test.ts`
  - `scripts/publish-packs.ts`, `scripts/publish-packs.test.ts`
  - `packages/devtools/src/networkProtocol.ts`, `packages/devtools/src/network.test.ts`
  - `packages/i18n/src/extract/bindings.ts`, `packages/i18n/src/plugin/index.test.ts`
  - `.changeset/build-tooling-devtools-i18n-fixes.md`
- **Approach:**

  | Bug | Where | Rule | Fix direction | Draft |
  |---|---|---|---|---|
  | #8 | `plugin/linking.ts` `parseLinking` | Test: "without duplicates"; `mergeLinking` compares case-insensitively | Deduplicate on the lower-cased value, keeping the first spelling | Untested |
  | #29 | `tsconfigPaths.ts` `readConfig` | Comment: "Later parents override earlier ones"; TypeScript's parser is the oracle | Use the seen set for cycle detection on the current ancestry path only | Verified on a scratch copy |
  | #30 | `workspaceSource.ts` exports lookup | JSDoc: dev builds compile linked packages from `src` | Normalise root shorthand (`string` or a conditions object) to the `"."` entry | Verified on a scratch copy |
  | #31 | `workspaceSource.ts` condition resolution | Comment: follows Node's conditional-export rules | Try the next matching condition when a nested branch resolves to nothing; an explicit `null` still blocks | Verified on a scratch copy |
  | #7 | `create-flyck/src/install.ts` `setupCommands` | JSDoc: returns "shell lines" | Single-quote any folder outside a safe character set | Untested |
  | #32 | `scripts/pack-all.ts` `workspacePackages` | Root `package.json` declares `packages/examples/*/Modules/*` | Expand `*` in every path segment; keep exact-directory exclusions | Verified on a scratch copy |
  | #33 | `scripts/publish-packs.ts` `distTag` | npm rejects tags that parse as a semver range | Reject the prerelease IDs `x` and `X` locally | Verified |
  | #46 | `networkProtocol.ts` `displayUrl` | Its JSDoc and the docs: query values and credentials stay out of the history | A path segment that decodes to a URL, or contains `/`, `?`, `#`, `@` or `=`, is shown as `:id`; apply the same check where mock and replay decide a URL is private | Untested |
  | #19 | `i18n/src/extract/bindings.ts` `visitOptions` | Plugin test: route `tab`, `screen`, `screenOptions` translators are extracted | Accept non-computed string-literal keys as well as identifiers | Untested |

- **Patterns to follow:** `tsconfigPaths.oracle.test.ts` compares against TypeScript's own parser and is where #29's diamond case belongs; `scripts/pack-all.test.ts` scratch-root fixtures.
- **Test scenarios:**
  - #8: `schemes: ["myapp", "MyApp"]` and `domains: ["example.com", "EXAMPLE.com"]` each yield one entry.
  - #29: `tsconfig.json` extends `left` then `right`, both extend `base`, only `left` overrides `paths`. Expect the same result as TypeScript (`base`).
  - #29 unchanged: a real `extends` cycle still terminates.
  - #30: `exports: "./dist/index.js"` and `exports: { "import": "./dist/index.js" }` resolve to `src/index.ts`.
  - #31: `{ ".": { "nitro-ui": { "browser": "./dist/browser.js" }, "import": "./dist/index.js" } }` resolves to `src/index.ts`.
  - #31: an explicit `null` target still blocks resolution.
  - #7: folders `my$HOME-app`, ``a`b``, `it's` and one with a space each produce a line a POSIX shell changes into literally; `plain` is unquoted.
  - #32: a scratch root with `packages/examples/*/Modules/*` finds the nested package; the two existing exclusions still exclude.
  - #33: `1.0.0-x.0` and `1.0.0-X.0` throw; `1.0.0-alpha.0` gives `alpha`; `1.0.0-Latest.0` gives `Latest`.
  - #46: a proxy URL whose path segment encodes `https://u:secret@origin.dev/a.png` shows no `secret`.
  - #46: a nested URL with encoded query values and an email shows neither.
  - #46 unchanged: ordinary paths, top-level userinfo, query values and fragments redact as today.
  - #19: `'screenOptions': ({t}) => ({ title: t('Title') })` extracts `Title` and is rewritten like the unquoted form; the same for a quoted `'headerSearch'` and `'placeholder'`.
- **Verification:** New scenarios fail before and pass after; tests in `packages/flyck` plugin, `packages/create-flyck`, `packages/devtools`, `packages/i18n` and the root `scripts` tests pass; affected packages type-check.

---

## Verification Contract

Executors run only what `AGENTS.md` allows a worker to run. Everything workspace-wide is deferred to the integrated `main` checkout and reported as deferred.

| Check | Command | Applies to | When |
|---|---|---|---|
| Focused tests | `bunx vp test run <test files>` from the owning package directory | Every unit, its listed test files | During the unit |
| Package tests | `bun run --cwd packages/<pkg> test` | Each package a unit changes | Before the unit is done |
| Script tests | `bunx vp test run scripts/pack-all.test.ts scripts/publish-packs.test.ts` from the repo root | U8 | Before U8 is done |
| Type-check | `bun run --cwd packages/<pkg> typecheck` | Each package a unit changes | Before the unit is done |
| Format | `bunx vp fmt --check <changed files>` | Changed files only | Before each commit |
| Lint | `FLYCK_CHANGED_ONLY=1 bunx vp lint --deny-warnings <changed files>` | Changed source files only | Before each commit |
| Fails-before proof | Run each new test against the code at `1f5340c6` for that file | Every bug | Once per bug, recorded in the commit or PR body |
| Deferred to `main` | `bun run check`, the `flyck` JavaScript size gate, `packages/type-tests`, `scripts/test-recovery-swift.sh`, telemetry native consent shells, docs build | Whole change | After integration; reported, not run by workers |

No build, packaging, benchmark, native build, simulator or emulator runs in a worker. No model-checker run is required for completion; the regression tests are the proof.

---

## Definition of Done

**Global**

- All 46 bug IDs and the JSDoc defect are closed by a commit that names the ID, and each has a regression test shown to fail on `1f5340c6` and pass now.
- Every package a unit changed passes its own tests and type-check; changed files pass format and lint.
- Each published package changed has an entry in its unit's changeset.
- The security review has covered #37, #38, #39, #16, #13, #17, #20, #36 and #46, and its findings are resolved or recorded.
- No native source file, and none of the files behind the deferred owner decisions, is changed.
- Abandoned attempts, debug logging and scratch fixtures are removed from the diff.
- The PR body lists the bug IDs per unit, the checks deferred to `main`, the Open Questions, and any bug whose fix differs from its draft.

**Per unit**

| Unit | Done when |
|---|---|
| U1 | The seven interleavings leave no credential after sign-out, and sign-out never waits for an unlock |
| U2 | A revoked purchase is unentitled with the backend down; prototype-named flags and variants behave normally; a late permission check cannot overwrite a request's answer |
| U3 | No stale stop, load or connect completion changes recorder, player or link state |
| U4 | Blocker destination equals landing; mixed-case paths land in the right outlet; collapsed `//` hrefs are refused; header search keeps scope; a popped screen keeps its options across updates |
| U5 | A cancelled write is never sent after its mutation left the cache; a throwing or second listener costs no other listener its event |
| U6 | The eight style, UI and image scenarios pass with existing behaviour unchanged |
| U7 | Manifest, plist and icon cleanup preserve app-owned content; version ranges match npm for the cited cases; the MCP reader never returns outside content in the tested interleaving |
| U8 | tsconfig and exports resolution match their oracles; the nested workspace is found; wildcard dist-tags are rejected; nested URLs are redacted; quoted route keys are extracted |

---

## System-Wide Impact

- **Credentials and sessions (U1).** The vault's ordering changes for every adapter that keeps credentials in a `CredentialVault`. Sign-out, unlock and lock-setting changes are user-visible paths in every app using `@flyck/auth`.
- **Entitlements (U2).** Offline users with a still-owned purchase keep access; offline users whose purchase the store has revoked lose it at the next refresh.
- **Null-prototype objects (U2, U6, U7).** Flag snapshots, style class tables and parsed plist dictionaries lose inherited methods. Any caller using `hasOwnProperty` or `toString` on them directly would break; consumers are checked per KTD5.
- **Route matching (U4).** Apps relying on mixed-case paths falling outside a tab or modal layout will see those screens move into the layout the router already matched.
- **Developer tooling (U7, U8).** `flyck doctor` reports some previously accepted version ranges as unsatisfied; dev builds resolve more linked packages to source; `pack-all` enumerates one more (private) workspace.
- **Agent tools (U7).** The MCP file reader returns `undefined` in a race it previously lost. Tool contracts and the read-only surface are unchanged.

---

## Risks & Dependencies

| Risk | Mitigation |
|---|---|
| The auth patch is the largest and was never type-checked or run with the router-dependent auth tests | U1 runs the whole `packages/auth` suite and type-check; security review reads the final diff, not the draft |
| A fix changes behaviour an existing test encodes | Stop condition: report the test and the cited rule instead of editing the test to pass |
| Lanes sharing one checkout collide on the index or on a file | Ownership is listed per unit and is disjoint; commits are staged by path; `.changeset/` files have distinct names |
| The `flyck` size gate fails on `main` after integration | Fixes are small; the gate result is reported from `main` and addressed there |
| JS-level fixes for device races do not match real native callback ordering | Tests assert the wrapper contract under the ordering native allows; device verification is listed as deferred to the rollout owner |
| Replay evidence disappears before a unit starts | KTD2: the failing steps in each unit are sufficient to write the test |
| #35 changes placement for apps that depended on the mismatch | Changeset entry names the behaviour change; `caseSensitive: true` restores strict matching |

---

## Sources & Research

- Hunt method and per-area findings, machine-local and best effort: `/tmp/flyck-tla/BRIEF.md`, `/tmp/flyck-tla/BRIEF2.md`, and `FINDINGS.md` under `/tmp/flyck-tla/` in `background`, `state`, `cli`, `plugin`, `style`, `native`, `device`, `data`, `router2`, `auth2`, `cli2`, `device2`, `background2`, `ui2`, `build2`, `db2`, `state2`, `devtools2`. A missing directory is not a blocker; the units above carry the failing steps and rules.
- Repository conventions: `AGENTS.md` (worker checks, worktree limits, validation on `main`), `scripts/ci-changed.sh` (what PR CI runs), `.github/workflows/ci.yml` (what `main` runs, including the size gate), `.changeset/config.json` and `.changeset/pre.json` (fixed group, alpha prerelease).
- Prior fixes in the same areas, for patterns and to avoid regressing them: `.changeset/auth-vault-unlock-during-hold.md`, `.changeset/auth-sign-in-after-sign-out.md`, `.changeset/auth-stale-protected-session.md`, `.changeset/env-proto-name.md`, `.changeset/tsconfig-extends-paths.md`, `.changeset/splash-video-end.md`, `.changeset/flags-variant-exposure.md`, `.changeset/tasks-transfer-restart.md`.
- External rules the fixes follow: CSS Values `clamp()` and custom-property invalid-at-computed-value-time semantics (#10, #11); npm semver caret ranges (#4) and dist-tag validation (#33); Node conditional exports resolution (#30, #31); TypeScript `extends` array merging (#29).
