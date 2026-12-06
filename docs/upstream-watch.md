# Upstream watch list

Open `margelo/nitro-ui` work that overlaps Flyck. It belongs to U22 of `docs/plans/2026-12-05-1011-refactor-flyck-package-split-plan.md`.

Flyck is a wrapper over stock Nitro UI (KTD20). Overlapping work is adopted, not forked. Before building in an area below, check its row.

## When to recheck

- At the start of every wave.
- On every Nitro UI release.
- Before building linking, platform resolution, keyboard or sheets.

Update the "Last checked" line each time. A row changes its action when the PR merges, closes or changes shape.

## State

- Last checked: 2026-12-06, rechecked against the v0.3.0...v0.4.0 tag diff for the 0.4.0 move (U23). Nitro UI packages are at 0.4.0 on npm; GitHub's latest release is still 0.3.0. The 26 watched PRs are 24 open, 2 merged and 0 closed. Upstream has 241 open PRs.
- Nitro UI 0.4.0 is published on npm. It includes the merged bundler/CLI/harness changes in #927 and cold-start bundle change in #989.
- Flyck moved to 0.4.0 on 2026-12-06 (U23). The `-cli` and `-harness` patches are deleted, because #927 ships every change they carried. #927 has no Release sourcemap retention, so the `-bundler` patch shrank to that one change; it is a new upstream candidate. The runtime patch now starts the process runtime with #989's `evaluateAsset` and copies nothing. #925 is not in 0.4.0, so the renderer patch keeps its gesture-error part.
- Nitro V1 merged to `margelo/nitro` main on 2026-12-05. We already run its nightly (alpha.137), so it changes nothing for us.
- `nitro-ui` main is 74 commits ahead of v0.3.0 and has 241 open PRs, many overlapping our work.

## Actions

- **adopt:** map Flyck's typed options onto the upstream API once it lands.
- **rebase onto:** change our own upstream PR to sit on top of this work.
- **gate on:** don't build the overlapping Flyck work until this PR is merged or closed.
- **watch:** no overlap yet. Recheck at each wave start.

## Table

| PR    | What it does                                                                               | Overlapping Flyck unit or area                                 | Action                                                                                  |
| ----- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| #927  | Bundler plugins from app.json, plus CLI and harness integration. Same API as our backport. | `nitro-ui-bundler`, `-cli` and `-harness` patches (KTD21), U19 | done (U23). `-cli`/`-harness` deleted; `-bundler` keeps sourcemaps only.                |
| #925  | Covers the gesture-error part of our renderer patch.                                       | `nitro-ui-renderer` patch (KTD21)                              | adopt                                                                                   |
| #989  | No bundle copy at cold start.                                                              | Android headless JS, `nitro-ui-runtime` patch (KTD21, U21)     | done (U23). Runtime patch rebased onto `evaluateAsset`.                                 |
| #1011 | Android ScrollView scrolls wide content sideways.                                          | Renderer patch's `NitroScrollView` (keyboard dismiss on drag)  | shipped in 0.4.0. Our keyboard dismiss now sits on the two-axis scroller.               |
| #1210 | Cached images no longer flash blank when image views recycle.                              | Image-heavy lists                                              | shipped in 0.4.0. Nothing to do.                                                        |
| #1223 | Offset iOS scroll content stays reachable.                                                 | Forms and keyboard insets (U4)                                 | shipped in 0.4.0. Nothing to do.                                                        |
| #981  | No Android tab bar jump on a colour scheme change.                                         | Android dark-mode switch (scheme switch hold)                  | shipped in 0.4.0. Overlaps our one-frame switch; no conflict seen.                      |
| #760  | ScrollView and List `onScroll`.                                                            | Flyck scroll wrappers                                          | shipped in 0.4.0. Flyck synthesises no scroll events; nothing to switch.                |
| #1217 | `androidEnableHardwareBitmap` on images, halving their memory.                             | Popped-screen capture, snapshots (`drawToBitmap`)              | shipped in 0.4.0. Opt-in only until hardware bitmaps are safe in our software captures. |
| #1024 | Android splash dismisses without a fade.                                                   | Splash hold (`@flyck/splash`), runtime patch                   | shipped in 0.4.0. Kept in the runtime patch.                                            |
| #1216 | `View.drawToBitmap` no longer crashes on views with shadows.                               | Popped-screen capture; gates hardware bitmaps (#1217)          | watch (open)                                                                            |
| #1188 | Linking. Touches the same iOS app and scene delegates as our delegate chain.               | U5 delegate chain, U3 and KTD19 linking contributions          | gate on                                                                                 |
| #1154 | Platform files through `resolve.extensions`, which also covers tsconfig aliases.           | U3 platform resolution, R12 path resolver                      | gate on                                                                                 |
| #1184 | Keyboard.                                                                                  | U4 keyboard helpers, `native/KeyboardScreen`                   | gate on                                                                                 |
| #1118 | Keyboard.                                                                                  | U4 keyboard helpers, renderer `keyboardDismissMode` (U21)      | gate on                                                                                 |
| #1183 | Keyboard.                                                                                  | U4 keyboard helpers                                            | gate on                                                                                 |
| #1181 | Keyboard.                                                                                  | U4 keyboard helpers                                            | gate on                                                                                 |
| #976  | Sheets: detents and options.                                                               | Sheet options in `@flyck/ui` and core navigators (U7)          | adopt                                                                                   |
| #977  | Sheets: detents and options.                                                               | Same                                                           | adopt                                                                                   |
| #978  | Sheets: detents and options.                                                               | Same                                                           | adopt                                                                                   |
| #979  | Sheets: detents and options.                                                               | Same                                                           | adopt                                                                                   |
| #1012 | Transitions.                                                                               | Typed transition options (U20)                                 | adopt                                                                                   |
| #875  | Transitions.                                                                               | Typed transition options (U20)                                 | adopt                                                                                   |
| #1065 | Full-screen back swipe.                                                                    | Typed back-swipe option (U20)                                  | adopt                                                                                   |
| #1018 | Share sheet.                                                                               | `@flyck/share` (U8)                                            | watch                                                                                   |
| #1030 | `ErrorUtils`.                                                                              | `@flyck/telemetry` error capture (U13)                         | watch                                                                                   |
| #1101 | OTA updates.                                                                               | None yet                                                       | watch                                                                                   |
| #1199 | Repro: debug bundle fails in Hermes on `import.meta.env`.                                  | `@flyck/env` (U8), bundler compatibility                       | watch                                                                                   |
| #1169 | Environment variables.                                                                     | `@flyck/env` (U8)                                              | watch                                                                                   |
| #1254 | Header buttons, menus, search and large titles for stack screens.                          | `nitro-ui-navigation` header search and bar items (KTD21)      | adopt                                                                                   |
| #1238 | Configure native tab bar colors.                                                           | Android Material tab bar look (KTD21)                          | adopt                                                                                   |
| #1244 | Build `NITRO_PUBLIC_` variables from `.env` files into bundles.                            | `@flyck/env` (U8)                                              | adopt                                                                                   |
| #1245 | Stop the dev server when `nitro-ui start` is terminated.                                   | Nitro UI CLI integration (KTD21)                               | adopt                                                                                   |
| #1227 | Emit source maps for release bytecode.                                                     | Nitro UI bundler integration (KTD21, U19)                      | adopt                                                                                   |

## Our own upstream PRs

Tracked in U21 of the plan, one draft per patch area. None is opened without the user's go-ahead. When one is opened, add its row here with the action "ours".

Candidates not yet drafted, from the alpha's wave F (2026-12-06):

- **`nitro-ui-navigation`, Android tab bar during a push:** the tab bar hides together with a push, and each stack keeps its own pending transition, so a tab switch, another stack's commit or a removed incoming screen can't leave the bar hidden or show it early.
- **`nitro-ui-renderer`, default text after a scheme switch:** mounted `Text` redraws when the default colour or size changes outside a React commit. Without it, iOS text already on screen keeps the old scheme's colour. Check whether Android needs the same.
- **`nitro-ui-runtime`, splash hold on Activity recreate:** the core-splashscreen readiness hold releases itself when its Activity is destroyed, finishing or reconfiguring, so a forced-scheme recreate can't freeze every frame.
- **`nitro-ui-navigation`, push and back pictures:** the outgoing picture holds until the incoming transition starts and fades on the same curve; a popped screen is captured (software first, a capped and released `HardwareRenderer` on API 29+ as fallback); the status bar fallback follows the current scheme.
