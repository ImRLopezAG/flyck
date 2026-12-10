# List benchmark: flyck `List` vs FlashList v2 vs Legend List

_Measured 2026-12-09 on simulators/emulators, Release builds. Branch `feat/list-bench`. Second
round: the first round's method had flaws (below), and flyck's `List` has changed since._

**Short version.** Each list now runs in its own minimal app, and a native probe measures UI-thread
frames and visible blank area the same way for all three. flyck's `List` showed **no blank area on screen (native probe) in
any scenario on either platform**, apart from 0–2 frames in iOS prepend, held 60 fps through flings on both, now stays pinned through 60
appended messages on a 10,000-row Android chat (it failed before), and used the least CPU in most
iOS scenarios. It **still loses** where rows render continuously or data changes: iOS append (71
dropped frames against 0), Android's FlashList-style scroll, slow scroll and prepend (dropped frames,
gfx p90, and CPU on Android slow/prepend), and memory in most scenarios. The common cause is that
NitroUI renders each row's React content on the UI thread. Simulator and emulator numbers;
read them as relative.

## What was compared

|                        | flyck `List`                                | FlashList v2                                                                                  | Legend List                                                 |
| ---------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Version                | `@flyck/ui` (this branch) on NitroUI 0.4.0  | `@shopify/flash-list` 2.3.3                                                                   | `@legendapp/list` 3.9.4                                     |
| Runtime                | NitroUI, Hermes, JS on the **main** thread  | React Native 0.88.1, New Architecture (Fabric, bridgeless), JS thread                         | same                                                        |
| App                    | `packages/examples/list-bench-flyck`        | `packages/examples/list-bench-flashlist`                                                      | `packages/examples/list-bench-legendlist`                   |
| Sizes                  | `getFixedItemSize` (exact)                  | measured (v2 has no fixed-size prop)                                                          | `getFixedItemSize` + `estimatedItemSize` 80                 |
| Bottom start / pinning | `initialScrollAtEnd`, `maintainScrollAtEnd` | `maintainVisibleContentPosition.startRenderingFromBottom`, `autoscrollToBottomThreshold: 0.2` | `initialScrollAtEnd`, `maintainScrollAtEnd`, `recycleItems` |

Each list runs in its own minimal app with nothing but the benchmark screen (no database, i18n,
telemetry or devtools), a title bar and the same row component. All three use one module for the
data and the workload, `packages/examples/list-bench-flyck/src/bench/benchData.ts` (seed 20261209):
10,000 messages, text bubbles of 1–5 lines at a fixed 22 pt line height, about 12% photos (three
bundled PNGs at fixed sizes), and timestamps. The generator decides every row's height.

## Method

`scripts/run-list-bench.ts` cold-launches each run through the T3 `agent-device` CLI with a deep
link; the app runs the workload itself and posts its result. 3 runs per list, scenario and platform,
lists interleaved within each run. Tables show the median and the min–max of the 3 runs.

Scenarios:

1. **cold**: launch to the first row's commit, and memory after it.
2. **scroll** (from FlashList's repository, see below): unanimated `scrollToOffset` every animation
   frame at 7 points per elapsed millisecond, from the newest message 150,000 pt toward older ones
   and back (about 1,500 rows each way, 21 s each way).
3. **fling**: 40 animated `scrollToOffset` jumps, newest to oldest across the whole 10,000 rows,
   700 ms apart. Each jump covers about 25,000 pt: the "rapid flings" of the article below.
4. **slow**: 0.36 pt/ms toward older messages for 20 s.
5. **prepend**: start with the newest 200 messages and scroll up at 0.84 pt/ms for 30 s. The runner
   loads a page of 50 older messages whenever less than one screen of rows is left above the
   viewport, so every list gets the same pages at the same positions.
6. **append**: 10,000 messages pinned to the bottom, one incoming message per second for 60 s.

Metrics, and where each comes from:

- **From FlashList's repository** (`src/benchmark/useBenchmark.ts`, `AutoScrollHelper.ts`,
  `JSFPSMonitor.ts`, read and re-implemented, no code copied): the scripted **scroll** pattern (7 px
  per ms, unanimated, to the end and back), and **JS FPS** as average and minimum over one-second
  windows (`fps`, `minFps`). FlashList v1's docs (`fundamentals/metrics.md`) define the **blank
  area** metric (`onBlankArea`: cumulative and maximum blank space while scrolling); v2 removed
  `onBlankArea`, so all three lists are measured by our own probe (next point). FlashList's
  performance docs also prescribe Release builds, which every number here uses.
- **Native probe (ours, identical in the three apps)**: `BenchNativeProbe` (iOS: CADisplayLink in the
  AppDelegate; Android: Choreographer in the activity) records every UI-thread frame interval and,
  on every frame, the list's **visible blank area**: viewport height not covered by a rendered row,
  where a row is a view as wide as the list with one of the benchmark's exact row heights holding at
  least one drawn leaf view. It reads the view hierarchy, so it sees what is on screen for all three
  lists the same way. `uiFpsAvg`/`uiFpsMin` (per-second windows), `uiDroppedFrames`,
  `nativeBlankFrames` (frames with any blank: blank flashes), `nativeBlankArea` (points summed over
  frames), `nativeMaxBlank` (worst frame). The React Native rows set `collapsable={false}` so Fabric
  does not flatten the row view the probe looks for.
- **JS-commit probe** (`blankFrames`, `cumulativeBlankArea`): rows in the viewport, from exact
  offsets, whose React content has not committed. Kept for continuity; on React Native it sees the JS
  commit, not the mount on the UI thread, so it undercounts there.
- **From the article** ([pkgpulse, 2026](https://www.pkgpulse.com/guides/flashlist-vs-flatlist-vs-legendlist-react-native-lists-2026)):
  its three axes, FPS during fast scrolling and flings of a 10,000-item list as **floor and average**,
  **visible blank flashes** during rapid flings, and **memory for 10,000 items**. The article
  quotes community numbers without a method; here the same axes are measured with the method above
  (summary table).
- Android `dumpsys gfxinfo` (`gfxP90Ms`) reset at each scenario's start; memory: iOS `footprint`,
  Android `dumpsys meminfo` TOTAL PSS, at the end of each run; CPU: process CPU time over the
  scenario (iOS `ps` for the process found by bundle id through the simulator's launchd; Android
  `/proc/<pid>/stat`).

Environment: Apple M3 Ultra host. iPhone 18 Pro simulator, iOS 27.2, 60 Hz. Android emulator
`Medium_Phone_API_37.0`, Android 17, arm64-v8a. Raw rows: `docs/research/list-benchmark-ios.jsonl`
and `list-benchmark-android.jsonl`. Videos: `/tmp/flyck-bench/list-bench-v2/*.mp4` (local only).

## What changed in the method since the first round

- **Same host for all three.** flyck ran inside chat-bench, a full app (routing, auth, database,
  i18n, telemetry); it now runs in `list-bench-flyck`, as minimal as the React Native apps. One app
  per list, separate bundle ids.
- **iOS CPU.** The driver found flyck's process by its executable path, which matched another app's
  `NitroUI.app`, so flyck's iOS CPU read 0. It now looks the process up by bundle id.
- **Blank frames.** The first round's only probe flagged FlashList blank on nearly every frame of
  the slow scroll: it mapped offsets to rows assuming no space before the first row, and FlashList
  v2's onScroll offsets did not match that. The JS probe now takes the leading space from the list's
  reported content size, and the native probe above measures pixels for all three.
- **Prepend paging.** `onStartReached` fired 19, 2 and 0 times for the three lists under the same
  driver. Pages now load by scroll position, identically for all three, and the scroll speed is per
  millisecond: React Native's JS thread ran at about 30 fps on the emulator, so a per-frame speed
  scrolled those lists half as far (an intermediate run prepended 2 pages for flyck and none for
  the others).
- **FlashList's scroll pattern** and per-second FPS floors were added, and the article's axes.

## Summary in the article's shape

FPS is the native probe's UI-thread rate: per-second floor / average. Blank flashes are frames in
which the native probe saw part of the viewport not covered by a rendered row. Memory is after the
fling, with all 10,000 items loaded. Medians of 3 runs.

| Platform | List         | Fling FPS floor / avg (UI) | Scroll FPS floor / avg (UI) | Blank flashes, fling (frames) | Blank flashes, scroll (frames) | Memory, 10,000 items after fling (MB) |
| -------- | ------------ | -------------------------- | --------------------------- | ----------------------------- | ------------------------------ | ------------------------------------- |
| ios      | flyck        | 60 / 60                    | 60 / 60                     | 0                             | 0                              | 70                                    |
| ios      | FlashList v2 | 54 / 57.9                  | 60 / 60                     | 139                           | 0                              | 66                                    |
| ios      | Legend List  | 60 / 60                    | 60 / 60                     | 0                             | 0                              | 64                                    |
| android  | flyck        | 58 / 59.8                  | 50.1 / 58.6                 | 0                             | 0                              | 101                                   |
| android  | FlashList v2 | 58 / 59.9                  | 53.1 / 59.4                 | 605                           | 171                            | 111.9                                 |
| android  | Legend List  | 58 / 59.8                  | 55.1 / 59.7                 | 484                           | 2                              | 129                                   |

## flyck before and after this round

"Before" is the first round (flyck inside chat-bench, old probe); "after" is this round. The method
changed in between (see above), so read these as direction, not exact deltas.

| Platform · scenario | Metric                                | Before                    | After  | FlashList v2 / Legend List now |
| ------------------- | ------------------------------------- | ------------------------- | ------ | ------------------------------ |
| Android · append    | stayed pinned (of 60)                 | 0                         | 60     | 60 / 60                        |
| Android · fling     | gfx p90 frame                         | 133 ms                    | 27 ms  | 34 / 34 ms                     |
| Android · fling     | blank frames (JS probe; native probe) | 826                       | 0; 0   | 604; 605 / 57; 484             |
| Android · fling     | CPU                                   | 78%                       | 29%    | 37% / 28%                      |
| Android · fling     | memory                                | 252 MB                    | 101 MB | 112 / 129 MB                   |
| iOS · append        | dropped frames (main thread)          | 193                       | 71     | 0 / 0                          |
| iOS · fling         | memory                                | 97 MB                     | 70 MB  | 66 / 64 MB                     |
| iOS · fling         | CPU                                   | not measured (lookup bug) | 19.6%  | 44.8% / 29.2%                  |

## Root causes and fixes

1. **Android `maintainScrollAtEnd` on 10,000 rows (pinned 0/60).** A new device test with 10,000
   mixed-height rows failed first: the list's end offset was 919,466.7 pt where the rows add up to
   919,085.7 pt. The Android list rounded each declared row to whole pixels separately, so 10,000
   roundings drifted the content length by 381 pt, and JavaScript's "at the end" check never matched
   the native offset. Row edges now round from the running total and each cell gets exactly the
   pixels between its edges. The test passes on both platforms.
2. **Each row bind re-rendered every cell.** NitroUI's JavaScript `List` (patched here) bumped the
   whole list's state inside `flushSync` on every native bind, so binding one row reconciled a portal
   for every live cell; a fling binds dozens a frame. Each cell now owns its state and a bind
   re-renders that cell only.
3. **iOS append (193 dropped frames).** An Xcode Time Profiler trace (`xctrace`, simulator) of the
   append run put 30% of main-thread samples in `FlyckCollectionView.apply`: the diffable data source
   hashing all 10,000 ids (12.8%), `UICollectionViewFlowLayout.prepareLayout` asking the delegate for
   every item's size (9.4%), converting the 10,000-item array from JavaScript (6.5%) and
   `JSON.stringify` of every row id (3.3%). The list now uses its own layout when sizes are declared
   (prefix sums recomputed from the first changed row, binary search for the visible range),
   applies updates as one batch of inserts and deletes found by common prefix and suffix, sends
   snapshots as changes (`applySnapshotChanges`: an appended message crosses the bridge as one row),
   inserts a single appended item without rebuilding the 10,000 rows, and builds row ids without
   `JSON.stringify`.
4. **Android fling (p90 133 ms).** The benchmark's fling is an animated `scrollToOffset` of about
   25,000 pt. `RecyclerView.smoothScrollBy` lays out and binds every row on the way, hundreds per
   jump, each a React render on the UI thread (an intermediate run: 10.9 fps floor, p90 101 ms). A
   long animated scroll now moves without animation to one screen short of the target and animates
   the last screen. Android updates also use prefix/suffix notifications instead of `DiffUtil` over
   10,000 rows, and an unanimated `scrollToOffset` within a screen scrolls by the difference instead
   of re-placing the row.

## Where flyck still loses, and why

- **iOS append: 71 dropped frames against 0.** About one frame per message. NitroUI runs JavaScript
  on the main thread, so the React render and commit of the new row, the data-source update and the
  `onScroll` handling all happen on the UI thread; React Native lists do that work on the JavaScript
  thread and the UI thread only mounts. In the profile above, synchronous JavaScript calls
  (`Callback.callSync`) were 68% of main-thread samples. The remaining fix is architectural (render
  off the main thread, or prepare rows ahead in idle time), not in the list.
- **Android scroll (FlashList's pattern): 120 dropped UI frames against 52 / 28, fps floor 50
  against 53 / 55, gfx p90 42 ms against 36 / 32, memory 124 MB against 119 / 102.** Same cause:
  each of the ~3,000 rows bound on the way renders on the UI thread. flyck shows no blank area while
  doing it (0 frames against 171 for FlashList).
- **Android slow and prepend: CPU 46–48% against 9–12%, 13–23 dropped frames against 0, gfx p90
  32 ms against 18.** Not profiled in this round. Both scroll one step per frame from JavaScript;
  flyck's JavaScript runs every frame at 60 Hz on the UI thread (the React Native apps' JS thread
  ran at about 30 Hz on this emulator), plus the native layout of each step. Treat the cause as
  unconfirmed.
- **Android append: 90 dropped frames against 45 / 75, memory 105 MB against 68 / 72.** As iOS
  append. The Android run used a build from before the last JavaScript fix (an indexed duplicate-id
  check on insert).
- **Memory, iOS and Android, most scenarios: 5–35 MB more** (cold 49 against 41 MB on iOS, 65
  against 60–62 MB on Android). Every recycled cell keeps a Nitro view tree and a React portal for its
  lifetime, on top of the native cell; slots are not released when the native pool drops a cell.
  Exception: Android fling, where flyck used the least (101 MB against 112 / 129).
- **Time to first rows on iOS:** 37 ms against 27–29 ms in-app (whole cold start: 2,424 ms against
  2,468 / 2,476 ms, dominated by the launch path).
- **Slow and prepend on iOS:** 3–4 dropped frames and a 58 fps floor, against 0 and 60.

## Caveats

- **Prepend is not comparable on Android.** With paging driven by scroll position, FlashList and
  Legend List never reached the top of the first 200 rows within 30 s (0 pages; flyck 2). Both keep
  the visible content in place while rows above are measured or re-laid out, which moves a scripted
  scroll back down; on iOS Legend List paged twice and FlashList 0–1 times. Read prepend's frame and
  CPU numbers as "scrolling up", and per-page renders only where pages > 0.
- **Simulators and emulators, not devices.** Absolute frame times mean little; rankings may change
  on hardware. Android's React Native JS thread ran at about 30 fps throughout (JS-side `fps`), and
  the UI thread at 60.
- **Different runtimes.** The JS-side FPS columns (`fps`, `minFps`) measure flyck's main thread and
  the React Native lists' JS thread. Compare UI-thread behaviour with the native probe and gfxinfo.
- **Sizes.** flyck and Legend List get exact sizes; FlashList v2 measures rows.
- **Battery: not measured.** On a device: Xcode's Energy gauge or Instruments' Energy Log on iOS;
  on Android `adb shell dumpsys batterystats --reset`, unplug, run the driver, then `adb shell dumpsys
  batterystats <pkg>`.
- Three runs per cell show spread, not significance.

## Reproduce

```sh
# Release builds: list-bench-flyck (nitro-ui ios|android --release), the two React Native apps (see their READMEs)
AGENT_DEVICE=<agent-device path from T3 device_open> bun scripts/run-list-bench.ts --platform ios --device <udid> --runs 3
AGENT_DEVICE=<…> bun scripts/run-list-bench.ts --platform android --device emulator-5554 --runs 3
bun scripts/run-list-bench.ts --platform ios --summarize
```

## All results (median, min–max of 3 runs)

#### ios · cold (runs: 3)

| Metric             | flyck            | FlashList v2     | Legend List      |
| ------------------ | ---------------- | ---------------- | ---------------- |
| coldStartMs        | 2424 (2423–2437) | 2468 (2454–2480) | 2476 (2456–2513) |
| firstRowsSinceJsMs | 37 (37–37)       | 29 (27–36)       | 27 (24–51)       |
| memoryMb           | 49 (49–49)       | 41 (41–41)       | 41 (41–41)       |

#### ios · scroll (runs: 3)

| Metric              | flyck            | FlashList v2        | Legend List      |
| ------------------- | ---------------- | ------------------- | ---------------- |
| uiFpsAvg            | 60 (60–60)       | 60 (60–60)          | 60 (60–60)       |
| uiFpsMin            | 60 (60–60)       | 60 (60–60)          | 60 (60–60)       |
| uiDroppedFrames     | 0 (0–0)          | 0 (0–0)             | 0 (0–0)          |
| fps                 | 60 (60–60)       | 60 (60–60)          | 60 (60–60)       |
| minFps              | 59.7 (59.3–59.7) | 60 (59.9–60)        | 60 (60–60)       |
| nativeBlankFrames   | 0 (0–0)          | 0 (0–0)             | 0 (0–0)          |
| nativeBlankArea     | 0 (0–0)          | 0 (0–0)             | 0 (0–0)          |
| nativeMaxBlank      | 0 (0–0)          | 0 (0–0)             | 0 (0–0)          |
| blankFrames         | 9 (9–9)          | 173 (161–174)       | 2 (0–3)          |
| cumulativeBlankArea | 1020 (1001–1405) | 73367 (65522–75028) | 60 (0–119)       |
| rowRenders          | 3169 (3169–3170) | 2747 (2727–2755)    | 3162 (3162–3163) |
| cpuPercent          | 21.2 (21.1–21.3) | 27.6 (27.5–27.8)    | 35.5 (34.8–35.9) |
| memoryMb            | 53 (53–55)       | 63 (63–63)          | 67 (67–67)       |

#### ios · fling (runs: 3)

| Metric              | flyck            | FlashList v2        | Legend List            |
| ------------------- | ---------------- | ------------------- | ---------------------- |
| uiFpsAvg            | 60 (60–60)       | 57.9 (57.6–58.3)    | 60 (60–60)             |
| uiFpsMin            | 60 (59–60)       | 54 (53–56)          | 60 (60–60)             |
| uiDroppedFrames     | 0 (0–1)          | 59 (47–66)          | 0 (0–0)                |
| fps                 | 60 (59.9–60)     | 55.1 (54.7–55.2)    | 60 (60–60)             |
| minFps              | 59.4 (59–59.4)   | 49 (48.9–50.7)      | 60 (60–60)             |
| nativeBlankFrames   | 0 (0–0)          | 139 (133–141)       | 0 (0–0)                |
| nativeBlankArea     | 0 (0–0)          | 77641 (75961–78235) | 0 (0–0)                |
| nativeMaxBlank      | 0 (0–0)          | 776 (776–776)       | 0 (0–0)                |
| blankFrames         | 0 (0–0)          | 9 (7–844)           | 284 (283–292)          |
| cumulativeBlankArea | 0 (0–0)          | 2319 (1475–639043)  | 122269 (121088–130670) |
| rowRenders          | 6825 (6824–6827) | 13915 (13889–13938) | 8184 (8147–8194)       |
| cpuPercent          | 19.6 (19.4–19.6) | 44.8 (44.4–44.8)    | 29.2 (29.1–29.3)       |
| memoryMb            | 70 (69–70)       | 66 (65–67)          | 64 (63–64)             |

#### ios · slow (runs: 3)

| Metric            | flyck            | FlashList v2     | Legend List      |
| ----------------- | ---------------- | ---------------- | ---------------- |
| uiFpsAvg          | 59.8 (59.8–59.9) | 60 (60–60)       | 60 (60–60)       |
| uiFpsMin          | 58 (58–59)       | 60 (60–60)       | 60 (60–60)       |
| uiDroppedFrames   | 3 (2–3)          | 0 (0–0)          | 0 (0–0)          |
| fps               | 59.9 (59.8–59.9) | 60 (60–60)       | 60 (60–60)       |
| minFps            | 58.1 (58–59)     | 60 (60–60)       | 60 (60–60)       |
| nativeBlankFrames | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          |
| nativeBlankArea   | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          |
| blankFrames       | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          |
| rowRenders        | 84 (84–84)       | 86 (86–86)       | 73 (73–73)       |
| cpuPercent        | 11.9 (11.5–11.9) | 17.8 (17.7–18.1) | 17.4 (17.1–18.2) |
| memoryMb          | 49 (49–49)       | 48 (48–48)       | 48 (48–48)       |

#### ios · prepend (runs: 3)

| Metric                            | flyck            | FlashList v2     | Legend List      |
| --------------------------------- | ---------------- | ---------------- | ---------------- |
| prepends                          | 2 (2–2)          | 1 (0–1)          | 2 (2–2)          |
| uiFpsAvg                          | 59.9 (59.8–59.9) | 60 (60–60)       | 60 (60–60)       |
| uiFpsMin                          | 58 (58–58)       | 60 (60–60)       | 60 (60–60)       |
| uiDroppedFrames                   | 4 (4–5)          | 0 (0–0)          | 0 (0–0)          |
| fps                               | 59.8 (59.8–59.8) | 60 (60–60)       | 60 (60–60)       |
| minFps                            | 58 (58–58.7)     | 60 (60–60)       | 60 (60–60)       |
| nativeBlankFrames                 | 1 (0–2)          | 0 (0–0)          | 0 (0–0)          |
| blankFrames                       | 0 (0–0)          | 19 (19–20)       | 0 (0–1)          |
| rendersPerPrependMedian           | 11 (11–11)       | 38 (0–38)        | 0 (0–0)          |
| existingRerendersPerPrependMedian | 0 (0–0)          | 20 (0–20)        | 0 (0–0)          |
| cpuPercent                        | 13 (12.6–13.4)   | 22.8 (22.6–23.4) | 21.2 (21.1–21.2) |
| memoryMb                          | 42 (42–42)       | 61 (61–62)       | 55 (54–55)       |

#### ios · append (runs: 3)

| Metric            | flyck            | FlashList v2  | Legend List    |
| ----------------- | ---------------- | ------------- | -------------- |
| pinnedAfterAppend | 60 (60–60)       | 60 (60–60)    | 60 (60–60)     |
| uiFpsAvg          | 58.8 (58.7–58.8) | 60 (60–60)    | 60 (60–60)     |
| uiFpsMin          | 58 (58–58)       | 60 (60–60)    | 60 (60–60)     |
| uiDroppedFrames   | 71 (68–76)       | 0 (0–0)       | 0 (0–0)        |
| fps               | 58.8 (58.8–58.9) | 60 (60–60)    | 60 (60–60)     |
| minFps            | 57.1 (57.1–57.9) | 60 (59.8–60)  | 59.9 (59.6–60) |
| nativeBlankFrames | 0 (0–0)          | 0 (0–0)       | 0 (0–0)        |
| blankFrames       | 0 (0–0)          | 8 (8–10)      | 0 (0–0)        |
| rowRenders        | 85 (85–85)       | 76 (76–76)    | 74 (74–74)     |
| cpuPercent        | 6.3 (6.2–6.4)    | 8.1 (7.9–8.4) | 6.3 (6.1–6.3)  |
| memoryMb          | 65 (65–66)       | 50 (50–50)    | 52 (51–54)     |

#### android · cold (runs: 3)

| Metric             | flyck            | FlashList v2     | Legend List      |
| ------------------ | ---------------- | ---------------- | ---------------- |
| coldStartMs        | 701 (644–789)    | 1402 (1372–1409) | 1431 (1327–1510) |
| firstRowsSinceJsMs | 32 (31–33)       | 87 (73–116)      | 75 (72–80)       |
| memoryMb           | 64.9 (64.9–65.6) | 61.7 (61.6–64)   | 60 (59.7–61.1)   |

#### android · scroll (runs: 3)

| Metric              | flyck               | FlashList v2           | Legend List         |
| ------------------- | ------------------- | ---------------------- | ------------------- |
| uiFpsAvg            | 58.6 (58.6–59.1)    | 59.4 (59.1–59.4)       | 59.7 (59.2–59.7)    |
| uiFpsMin            | 50.1 (49.4–52.1)    | 53.1 (51.1–55.1)       | 55.1 (53.3–57)      |
| uiDroppedFrames     | 120 (78–122)        | 52 (49–73)             | 28 (27–67)          |
| gfxP90Ms            | 42 (40–42)          | 36 (36–36)             | 32 (32–36)          |
| fps                 | 57.9 (57.7–58.4)    | 29.9 (29.5–30.3)       | 29.5 (29.4–29.9)    |
| minFps              | 51.4 (48.1–53.3)    | 26.9 (24.8–27.6)       | 27.8 (26.6–27.9)    |
| nativeBlankFrames   | 0 (0–0)             | 171 (131–186)          | 2 (0–2)             |
| nativeBlankArea     | 0 (0–0)             | 486 (314–812)          | 215 (0–266)         |
| nativeMaxBlank      | 0 (0–0)             | 189 (156–203)          | 156 (0–187)         |
| blankFrames         | 8 (8–10)            | 257 (253–269)          | 12 (5–12)           |
| cumulativeBlankArea | 1354 (1213–1443)    | 189247 (187819–200205) | 896 (484–1352)      |
| rowRenders          | 3161 (3161–3162)    | 2741 (2713–2755)       | 3196 (3179–3220)    |
| cpuPercent          | 52 (51.5–54)        | 46.1 (46–47.3)         | 51.3 (49.8–51.7)    |
| memoryMb            | 124.2 (123.6–124.3) | 119.1 (117.6–119.6)    | 101.9 (101.1–102.5) |

#### android · fling (runs: 3)

| Metric              | flyck            | FlashList v2           | Legend List            |
| ------------------- | ---------------- | ---------------------- | ---------------------- |
| uiFpsAvg            | 59.8 (59.6–59.9) | 59.9 (59.7–59.9)       | 59.8 (59.7–59.9)       |
| uiFpsMin            | 58 (57–59)       | 58 (58–58.1)           | 58 (58–59)             |
| uiDroppedFrames     | 12 (5–23)        | 8 (7–18)               | 9 (8–15)               |
| gfxP90Ms            | 27 (26–27)       | 34 (34–34)             | 34 (32–34)             |
| fps                 | 59.5 (59.2–59.8) | 28.4 (28.2–28.4)       | 29.5 (29.4–30.4)       |
| minFps              | 57.9 (56.2–59)   | 24.9 (23.7–25.4)       | 28.5 (27.9–28.7)       |
| nativeBlankFrames   | 0 (0–0)          | 605 (545–623)          | 484 (449–487)          |
| nativeBlankArea     | 0 (0–0)          | 359867 (355304–368205) | 363745 (350387–370191) |
| nativeMaxBlank      | 0 (0–0)          | 834 (834–834)          | 834 (834–834)          |
| blankFrames         | 0 (0–0)          | 604 (575–615)          | 57 (52–64)             |
| cumulativeBlankArea | 0 (0–0)          | 438762 (408646–479766) | 22381 (20113–28194)    |
| rowRenders          | 727 (727–731)    | 10463 (9845–10495)     | 7386 (7378–7400)       |
| cpuPercent          | 29.1 (28.9–29.2) | 37.3 (37.2–37.4)       | 28.3 (26.6–28.4)       |
| memoryMb            | 101 (100.9–101)  | 111.9 (111–113)        | 129 (112.9–131.2)      |

#### android · slow (runs: 3)

| Metric            | flyck            | FlashList v2     | Legend List      |
| ----------------- | ---------------- | ---------------- | ---------------- |
| uiFpsAvg          | 59.7 (59.6–59.7) | 60 (60–60)       | 60 (60–60)       |
| uiFpsMin          | 58 (56–58)       | 60 (60–60)       | 60 (60–60)       |
| uiDroppedFrames   | 13 (10–13)       | 0 (0–0)          | 0 (0–0)          |
| gfxP90Ms          | 32 (32–32)       | 18 (18–18)       | 18 (18–18)       |
| fps               | 59.5 (59.4–59.5) | 31.6 (30–32.2)   | 31.3 (30–32.1)   |
| minFps            | 57.1 (56.1–57.8) | 29.8 (29.8–29.9) | 29.9 (29.9–29.9) |
| nativeBlankFrames | 0 (0–0)          | 95 (58–97)       | 0 (0–0)          |
| nativeBlankArea   | 0 (0–0)          | 70 (42–72)       | 0 (0–0)          |
| blankFrames       | 3 (0–6)          | 0 (0–0)          | 0 (0–0)          |
| rowRenders        | 71 (71–71)       | 53 (50–53)       | 41 (41–42)       |
| cpuPercent        | 47.8 (46.1–48.5) | 9.1 (6.9–10.5)   | 8.8 (7.3–9.9)    |
| memoryMb          | 76.1 (76.1–76.3) | 66.5 (66.4–69.5) | 65.7 (65.7–65.7) |

#### android · prepend (runs: 3)

| Metric                            | flyck            | FlashList v2     | Legend List      |
| --------------------------------- | ---------------- | ---------------- | ---------------- |
| prepends                          | 2 (2–2)          | 0 (0–0)          | 0 (0–0)          |
| uiFpsAvg                          | 59.6 (59.3–59.8) | 60 (60–60)       | 60 (60–60)       |
| uiFpsMin                          | 56 (54.1–56)     | 60 (60–60)       | 60 (60–60)       |
| uiDroppedFrames                   | 23 (11–40)       | 0 (0–0)          | 0 (0–0)          |
| gfxP90Ms                          | 32 (31–34)       | 18 (18–19)       | 19 (19–19)       |
| fps                               | 59.3 (58.8–59.7) | 30.6 (30–32.5)   | 30.5 (30–30.6)   |
| minFps                            | 56.5 (52.1–56.6) | 29.8 (29.7–29.8) | 29.8 (29.7–29.8) |
| nativeBlankFrames                 | 0 (0–0)          | 25 (25–46)       | 0 (0–0)          |
| blankFrames                       | 4 (3–7)          | 0 (0–0)          | 0 (0–0)          |
| rendersPerPrependMedian           | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          |
| existingRerendersPerPrependMedian | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          |
| cpuPercent                        | 45.1 (43.7–45.7) | 11.8 (11–13.2)   | 11.4 (10.8–11.5) |
| memoryMb                          | 70.8 (70.8–70.9) | 71.7 (71.5–72.8) | 70.1 (70.1–70.3) |

#### android · append (runs: 3)

| Metric            | flyck            | FlashList v2     | Legend List      |
| ----------------- | ---------------- | ---------------- | ---------------- |
| pinnedAfterAppend | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       |
| uiFpsAvg          | 59.2 (59.2–59.3) | 59.6 (59.5–59.7) | 59.4 (59.4–59.4) |
| uiFpsMin          | 57 (56–57)       | 59 (59–59)       | 59 (59–59)       |
| uiDroppedFrames   | 90 (87–92)       | 45 (37–54)       | 75 (74–78)       |
| gfxP90Ms          | 20 (20–21)       | 32 (32–32)       | 32 (32–34)       |
| fps               | 58.5 (58.4–58.5) | 29.9 (29.9–29.9) | 30.2 (30–30.6)   |
| minFps            | 56.9 (56.7–56.9) | 29.4 (29.3–29.4) | 29.5 (29.4–29.8) |
| nativeBlankFrames | 0 (0–0)          | 1712 (1711–1713) | 0 (0–0)          |
| blankFrames       | 34 (31–37)       | 19 (16–27)       | 14 (13–15)       |
| rowRenders        | 72 (72–72)       | 78 (78–78)       | 74 (74–74)       |
| cpuPercent        | 7.1 (7.1–7.2)    | 13.6 (13.6–13.8) | 14 (13.8–14.2)   |
| memoryMb          | 105 (101–109.1)  | 67.5 (67.5–67.7) | 72.2 (72.1–72.4) |
