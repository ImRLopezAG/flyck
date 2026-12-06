# Upstream watch list

Open `margelo/nitro-ui` work that overlaps Flyck. It belongs to U22 of `docs/plans/2026-12-05-1011-refactor-flyck-package-split-plan.md`.

Flyck is a wrapper over stock Nitro UI (KTD20). Overlapping work is adopted, not forked. Before building in an area below, check its row.

## When to recheck

- At the start of every wave.
- On every Nitro UI release.
- Before building linking, platform resolution, keyboard or sheets.

Update the "Last checked" line each time. A row changes its action when the PR merges, closes or changes shape.

## State

- Last checked: 2026-12-06. The list was seeded from the user's survey of the upstream repository. Each row's detail is confirmed at the first recheck in U22.
- Nitro UI is still 0.3.0, with no new release.
- Nitro V1 merged to `margelo/nitro` main on 2026-12-05. We already run its nightly (alpha.137), so it changes nothing for us.
- `nitro-ui` main has 70 unreleased commits and 223 open PRs, many overlapping our work.

## Actions

- **adopt:** map Flyck's typed options onto the upstream API once it lands.
- **rebase onto:** change our own upstream PR to sit on top of this work.
- **gate on:** don't build the overlapping Flyck work until this PR is merged or closed.
- **watch:** no overlap yet. Recheck at each wave start.

## Table

| PR    | What it does                                                                     | Overlapping Flyck unit or area                                 | Action                                                                   |
| ----- | -------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------ |
| #927  | Bundler, CLI and harness changes. Same API as our backport.                      | `nitro-ui-bundler`, `-cli` and `-harness` patches (KTD21), U19 | adopt. Delete those patches once a Nitro UI release containing it ships. |
| #925  | Covers the gesture-error part of our renderer patch.                             | `nitro-ui-renderer` patch (KTD21)                              | adopt                                                                    |
| #989  | No bundle copy at cold start.                                                    | Android headless JS, `nitro-ui-runtime` patch (KTD21, U21)     | rebase onto                                                              |
| #1188 | Linking. Touches the same iOS app and scene delegates as our delegate chain.     | U5 delegate chain, U3 and KTD19 linking contributions          | gate on                                                                  |
| #1154 | Platform files through `resolve.extensions`, which also covers tsconfig aliases. | U3 platform resolution, R12 path resolver                      | gate on                                                                  |
| #1184 | Keyboard.                                                                        | U4 keyboard helpers, `native/KeyboardScreen`                   | gate on                                                                  |
| #1118 | Keyboard.                                                                        | U4 keyboard helpers, renderer `keyboardDismissMode` (U21)      | gate on                                                                  |
| #1183 | Keyboard.                                                                        | U4 keyboard helpers                                            | gate on                                                                  |
| #1181 | Keyboard.                                                                        | U4 keyboard helpers                                            | gate on                                                                  |
| #976  | Sheets: detents and options.                                                     | Sheet options in `@flyck/ui` and core navigators (U7)          | adopt                                                                    |
| #977  | Sheets: detents and options.                                                     | Same                                                           | adopt                                                                    |
| #978  | Sheets: detents and options.                                                     | Same                                                           | adopt                                                                    |
| #979  | Sheets: detents and options.                                                     | Same                                                           | adopt                                                                    |
| #1012 | Transitions.                                                                     | Typed transition options (U20)                                 | adopt                                                                    |
| #875  | Transitions.                                                                     | Typed transition options (U20)                                 | adopt                                                                    |
| #1065 | Full-screen back swipe.                                                          | Typed back-swipe option (U20)                                  | adopt                                                                    |
| #1018 | Share sheet.                                                                     | `@flyck/share` (U8)                                            | watch                                                                    |
| #1030 | `ErrorUtils`.                                                                    | `@flyck/telemetry` error capture (U13)                         | watch                                                                    |
| #1101 | OTA updates.                                                                     | None yet                                                       | watch                                                                    |
| #1199 | Environment variables.                                                           | `@flyck/env` (U8)                                              | watch                                                                    |
| #1169 | Environment variables.                                                           | `@flyck/env` (U8)                                              | watch                                                                    |

## Our own upstream PRs

Tracked in U21 of the plan, one draft per patch area. None is opened without the user's go-ahead. When one is opened, add its row here with the action "ours".

Candidates not yet drafted, from the alpha's wave F (2026-12-06):

- **`nitro-ui-navigation`, Android tab bar during a push:** the tab bar hides together with a push, and each stack keeps its own pending transition, so a tab switch, another stack's commit or a removed incoming screen can't leave the bar hidden or show it early.
- **`nitro-ui-renderer`, default text after a scheme switch:** mounted `Text` redraws when the default colour or size changes outside a React commit. Without it, iOS text already on screen keeps the old scheme's colour. Check whether Android needs the same.
- **`nitro-ui-runtime`, splash hold on Activity recreate:** the core-splashscreen readiness hold releases itself when its Activity is destroyed, finishing or reconfiguring, so a forced-scheme recreate can't freeze every frame.
- **`nitro-ui-navigation`, push and back pictures:** the outgoing picture holds until the incoming transition starts and fades on the same curve; a popped screen is captured (software first, a capped and released `HardwareRenderer` on API 29+ as fallback); the status bar fallback follows the current scheme.
