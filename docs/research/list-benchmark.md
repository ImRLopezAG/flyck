# List benchmark: flyck `List` vs FlashList v2 vs Legend List

_Measured 2026-12-09 on simulators/emulators, Release builds. Branch `feat/list-bench`. Second
round: the first round's method had flaws (below), and flyck's `List` has changed since. The latest
results are the seventh round (iOS navigation attach), the sixth round (iOS first rows, measured
on screen) and the fifth round (Nitro UI 0.6.0, cold-booted emulator), below._

**Short version.** Each list now runs in its own minimal app, and a native probe measures UI-thread
frames and visible blank area the same way for all three. flyck's `List` showed **no blank area on screen (native probe) in
any scenario on either platform**, apart from 0–2 frames in iOS prepend, held 60 fps through flings on both, now stays pinned through 60
appended messages on a 10,000-row Android chat (it failed before), and used the least CPU in most
iOS scenarios. It **still loses** where rows render continuously or data changes: iOS append (71
dropped frames against 0), Android's FlashList-style scroll, slow scroll and prepend (dropped frames,
gfx p90, and CPU on Android slow/prepend), and memory in most scenarios. The common cause is that
NitroUI renders each row's React content on the UI thread. Simulator and emulator numbers;
read them as relative.

**Binary size.** What the native list adds to an app's download, next to FlashList and Legend List,
is in [list-binary-cost.md](list-binary-cost.md): 62.5 KiB on Android and 83.1 KiB on iOS, now
shipped only to apps that install `@flyck/list`.

## Eighth round (2026-12-12): row binds, the slow-bind warning and prewarming

**Short version.** A debug build of chat-bench on a 60 Hz Android phone warned that text, photo and
voice rows "took over 8.3 ms (a frame at 120 Hz) to bind 5 times", each the first time that row
type appeared, while the list measured 1.65–2.15% janky frames. The warning used a fixed 120 Hz
budget, counted slow binds over the whole session, and counted the binds that create a row's views,
the first of each type included. It now lives in flyck (`packages/ui/src/listBindMonitor.ts`; the
Nitro UI patch only times each bind and reports it through `onBind`). The budget comes from the
display's current refresh rate, read from the native list. Binds that created native views are not
counted. The list warns only when 5 of a type's last 20 binds ran over budget.

Where bind time goes, from the list bench's per-bind timing (`onBind`, Release builds): the row
component's own render is 0.01–0.06 ms, so nearly all of a bind is React's reconciliation and
commit, which create or update the native views. Binds into new cells cost 0.3–2 ms and updates of
recycled cells 0.3–1.7 ms. The first bind of a type is the outlier, and only on iOS. Prewarming went
in on iOS only.

| Release build, quiet host (load 8–40), medians of 3 runs [min–max] | Scenario                     | Prewarm off          | Prewarm on                                   |
| ------------------------------------------------------------------ | ---------------------------- | -------------------- | -------------------------------------------- |
| iOS: first on-screen bind of the photo type                        | fling                        | 5.8 ms [2.9–6.4]     | 1.0 ms [0.9–1.0]                             |
|                                                                    | scroll                       | 10.0 ms [4.0–14.0]   | 0 ms (the row rendered ahead, nothing to do) |
|                                                                    | slow                         | 10.1 ms [9.5–10.1]   | 0 ms                                         |
| iOS: first bind of the text type (on screen at mount)              | cold                         | 3.2 ms [2.9–3.2]     | 5.7 ms [4.2–5.8]                             |
| iOS: janky UI frames (probe)                                       | fling / scroll / slow        | 10 / 0 / 0           | 8 / 0 / 0                                    |
| iOS: memory                                                        | cold / fling / scroll / slow | 42 / 69 / 50 / 46 MB | 42 / 68 / 50 / 45 MB                         |
| Android: first bind of the photo type, off                         | fling / scroll / slow        | 0.4 / 0.9 / 0.9 ms   | not added                                    |
| Android: gfx janky frames, p90                                     | fling / scroll / slow        | 42 / 55 / 25, 20 ms  | not added                                    |

On iOS the first row of a type pays a one-time cost: the first use of the row's code and native
classes. Later binds into new cells of the same type cost 0.5–1.5 ms. While the list is idle
(default run-loop mode, so never during a drag or a fling), it renders the nearest offscreen row of
each type with no cell into a spare cell root. The first cell UIKit creates for that type adopts the
root. The prewarm bind itself (6.5–12 ms) runs at idle, off screen. Text rows are on screen at mount
before any idle moment, so prewarming cannot help them. On Android the first bind of a type costs
no more than any bind into a new cell, so a prewarm there had at most 1 ms to save. It was built
and measured, then removed: under the loaded host (load 220–950) its effect was lost in noise.
Android accepts `prewarmRowsPerType` and ignores it.

Caveats. The emulator and simulator ran at 60 Hz. The host was loaded (load 650–950) during the first
before runs, so frame metrics from those runs are not comparable and are left out. The table's runs
are from a quiet host. The phone's warning came from a debug build, where a type's first bind also
runs its code unoptimised; that bind is no longer counted. Raw rows: `list-benchmark-v8-binds.jsonl`.

## Seventh round (2026-12-12): navigation attach

**Short version.** The sixth round (PR #31) found that flyck's rows were ready well before its
screen reached the window. The cause was in the patched `nitro-ui-navigation`: its iOS navigation
stack applied each React commit's screens with `DispatchQueue.main.async`, behind everything already
on the main queue. The stack now applies them in the run loop's next block phase
(`CFRunLoopPerformBlock` on the main run loop, in common modes). It still applies all of a commit's
changes as one update, outside the commit.

On a cold launch of the list bench, flyck's rows reach the screen about **110 ms sooner**:
`firstRowsShownSinceJsMs` fell from 289 ms to 177. On a quiet host, flyck's gap to the faster of
FlashList v2 and Legend List fell from 183 ms to 39. Opening a conversation in chat-bench is
unchanged for an ordinary chat (111 ms), and 19 ms faster at the median for the 10,000-message chat
(132 → 114 ms). Android has no such hop and does not change.

### Why the stack deferred its update

Stock Nitro UI 0.6.0 calls `setViewControllers` from each `appendChild`, `insertBefore` and
`removeChild`. A reset or a replace therefore showed UIKit every intermediate stack. UIKit then
reported pops nobody asked for (nitro-ui #932, #955). Flyck's patch (`8997f3d1`, 2026-12-04)
coalesces one commit's child changes into a single update. It does that by deferring the update
until the commit has returned. Running it synchronously at the end of the commit is not an option:

- React appends a new stack's screens before the stack is attached, so no child call knows the
  commit is complete.
- UIKit's show callbacks reach JavaScript synchronously (`notifyPop` uses `callSync`). Inside a
  commit, that would re-enter React.

So the update has to run after the JavaScript call that made the commit returns. The main queue was
one way to get there, but not the only one. The main queue is FIFO. At launch it holds scene
activation, timers and the first UIKit update, all queued ahead of the stack's update, so the update
waited for all of them. A block registered with `CFRunLoopPerformBlock` gives the same guarantee:
it runs only from the top of the run loop, never inside a commit, a layout pass or a UIKit callout.
It skips the queue's backlog, and usually runs in the same turn of the run loop. The renderer's
`LayoutRequests` already schedules its flush this way. Like that flush, the update calls
`CFRunLoopWakeUp`, because a block does not wake the run loop on its own.

What the change does not do: the stack still waits for an in-flight UIKit transition the way it did
before. UIKit can drop a stack set during a transition, and `didShow` then applies the requested
stack once the transition settles.

**Android.** `HybridNavigationStack.kt` applies each child change synchronously with `commitNow()`.
It has no hop to remove, so nothing changed there. Android was not measured again: its builds are
identical before and after.

### Safety checks (iOS simulator, Debug)

- **Existing tests.** The navigation device tests (`navigation`, `stack-sync`, `navigators`,
  `deep-links`, `restore`, `predictive-back`, `prevent-remove`, `sheet-detents`, `tab-press`,
  `events`, `native-bars`, `bar-items`) pass. So does the rest of chat-bench's device suite: 289 of
  291 tests. The other two are in `lab/notifications`, which can't schedule a notification on this
  simulator: its notification permission is stored as denied. Unit tests pass.
- **New device tests:** `__tests__/lab/stack-attach.harness.tsx`. Each screen carries its own bar
  button, so `barItemsState()` checks which screen the native stack shows on top, not only what the
  router expects. The cases:
  - push;
  - pop;
  - two pushes in one task;
  - two pushes a frame apart;
  - replace;
  - a native back while a push is still animating;
  - a deep link opened while a push is still animating;
  - a tab switch while a push is still animating;
  - a sheet opened over a push that is still animating;
  - a push while a sheet is open.

  State restoration is covered by `restore`. Two pushes in one task check the coalescing that the
  defer exists for.

- **Real gestures**, on a Release build with agent-device:
  - A back swipe that reverses halfway leaves the conversation in place, and Back still works.
  - A full swipe pops.
  - A swipe started right after tapping a chat: the push reached the screen, then the swipe popped
    it, three times out of three.
  - A deep link to another conversation goes through the system's "Open in…?" confirmation, so it
    cannot land mid-push. The harness case covers that race. On the device, the link opened Maya
    Torres, and Back returned to Chats.
  - A tab tap 60 ms after a chat tap doesn't land, because the conversation hides the tab bar as it
    pushes. Tabs and the stack kept working afterwards.

### First rows on screen, iOS (cold launch, all three lists interleaved)

The bench used the sixth round's probe and driver (PR #31), run on simulator `flyck-list-bench`
(iOS 27.2). Six blocks of 4 cold launches per list alternated between the old patch and the new
one: before, after, before, after, before, after. That gives 12 launches per list per build.
Blocks 1–2 waited for a host load below 12, and block 3 for a load below 8. All rows are in
`list-benchmark-v7-ios.jsonl`. Medians, with min–max in brackets:

| ms (all 12 launches)                                          | flyck before        | flyck after         | FlashList v2 before → after               | Legend List before → after                |
| ------------------------------------------------------------- | ------------------- | ------------------- | ----------------------------------------- | ----------------------------------------- |
| `firstRowsShownMs` (launch → rows on screen)                  | 2,835 (2,703–5,936) | 2,686 (2,614–7,397) | 2,675 (2,589–4,118) → 2,598 (2,543–4,886) | 2,682 (2,598–4,005) → 2,610 (2,574–6,004) |
| `firstRowsShownSinceJsMs` (screen's first render → on screen) | 289 (236–364)       | 177 (167–364)       | 93 (73–172) → 90 (72–162)                 | 90 (63–160) → 91 (59–103)                 |
| `firstRowsSinceJsMs` (first row's layout effect)              | 80 (66–121)         | 73 (66–166)         | 42 (33–78) → 34 (31–67)                   | 25 (21–52) → 27 (22–44)                   |
| flyck − faster other list, per launch (`firstRowsShownMs`)    | 202 (−149–3,255)    | 78 (−165–4,798)     |                                           |                                           |

Block 3 ran on a quiet host (load 7–8), with 4 launches each:

| ms (block 3)                                               | flyck before        | flyck after         | FlashList v2 before → after               | Legend List before → after                |
| ---------------------------------------------------------- | ------------------- | ------------------- | ----------------------------------------- | ----------------------------------------- |
| `firstRowsShownMs`                                         | 2,783 (2,762–2,910) | 2,628 (2,619–2,740) | 2,635 (2,592–2,689) → 2,581 (2,551–3,392) | 2,662 (2,648–2,864) → 2,619 (2,574–2,905) |
| `firstRowsShownSinceJsMs`                                  | 286 (236–289)       | 177 (170–179)       | 93 (87–97) → 94 (77–110)                  | 86 (67–101) → 89 (84–97)                  |
| flyck − faster other list, per launch (`firstRowsShownMs`) | 183 (101–262)       | 39 (−165–85)        |                                           |                                           |

- **How to read the two metrics.** `firstRowsShownSinceJsMs` is the cleaner one. It starts at
  flyck's own first render, so launch noise drops out. FlashList and Legend List did not move on it.
- **The launch-relative number.** In blocks 1–2, `firstRowsShownMs` had multi-second outliers for
  every list. FlashList v2 and Legend List, which did not change, read 72–77 ms slower at the median
  in the before blocks, so that metric is reliable only per block. Block 3 is the clean comparison.
- **Why it saved more than the sixth round's experiment.** That instrumented experiment saved 26 ms
  (182 → 156 ms to screen). These runs started from 289, because the main queue held more work at
  launch: each launch here also accepts the "Open in…?" alert through accessibility. The old update
  waited for whatever the queue held, so the saving grows with that backlog.

### Opening a conversation (chat-bench, iOS, Release)

This used a temporary probe that wasn't committed. A window gesture recognizer recorded each
touch-up. A `UIUpdateLink` action in the `afterCATransactionCommit` phase then logged the first
commit with the conversation's view controller in the window. It identified that controller by the
"Video call" bar item at the top of a navigation stack. That is push-to-first-frame: from the tap on
the chat row to the first frame of the push animation.

Four blocks alternated before, after, before, after. Each block relaunched the app, opened each chat
once to warm up, then 8 more times, going back between opens: 16 opens per chat per build. Medians,
with min–max in brackets (`list-benchmark-v7-push.jsonl`):

| Chat                           | before        | after         |
| ------------------------------ | ------------- | ------------- |
| Ilya Brandt (a short chat)     | 111 (107–162) | 111 (105–141) |
| Maya Torres (10,000 messages)  | 132 (101–211) | 114 (99–183)  |
| First open after launch (Ilya) | 258, 255      | 267, 261      |
| First open after launch (Maya) | 128, 136      | 137, 122      |

- **A warm app.** The main queue is usually empty, so the old hop cost little. The short chat
  doesn't change.
- **The 10,000-message chat.** It queues its own main-thread work during the push, and the update no
  longer waits behind it.
- **First opens after launch.** They don't change; there are only two of each, so read them as noise.

### What changed

- `patches/nitro-ui-navigation@0.6.0.patch`: `HybridNavigationStack.scheduleUpdate()` uses
  `CFRunLoopPerformBlock` on the main run loop in common modes, plus `CFRunLoopWakeUp`, instead of
  `DispatchQueue.main.async`. The coalescing and the transition handling are unchanged.
- `packages/examples/chat-bench/__tests__/lab/stack-attach.harness.tsx`: the device tests above.
- Upstream: listed in `docs/upstream-watch.md` as a candidate to send to Nitro UI, together with the
  coalescing it depends on.

## Sixth round (2026-12-11): iOS first rows

**Short version.** Most of the iOS gap in time to first rows (flyck 60–73 ms against 10–36) comes
from where each app stamps the moment, not from the list. The bench's `firstRowsSinceJsMs` is the
first row's layout effect, which falls at a different point in each list:

- **FlashList v2:** it fires at a JavaScript commit that holds one row, before the UI thread has
  mounted anything.
- **Legend List:** it fires at a commit whose rows stay at opacity 0 until the initial scroll lands.
- **flyck:** it fires only after the native list has been created and laid out, and has bound the
  row.

A new probe metric now times the same moment for all three lists: the first Core Animation commit
that puts a full viewport of rows on screen at the newest message. Pooled over the 18 cold launches
of each list, flyck shows its rows **2,681 ms** after the launch command, against **2,595**
(FlashList v2) and **2,616** (Legend List). That is 65–86 ms behind.

flyck's first-row commit is actually the earliest of the three: 2,529 ms against 2,555–2,557. But
its rows reach the screen 152 ms after that commit, where the others' take 40–59 ms.

Of that time, the list's own work is about 35 ms. The rest is spent elsewhere:

- The navigation stack attaches the bench screen to the window about 75 ms after the list has bound
  its rows.
- UIKit then draws its first frame of that screen.

No change to the list moved the on-screen number, so none ships. This round's change is the
measurement.

### What FlashList v2 and Legend List do (read from their source)

Both lists render **no rows in the screen's first commit**. A `useLayoutEffect` measures the list
synchronously (Fabric `measure`/`measureLayout`) and sets state, and React commits the rows in a
second commit in the same JavaScript task. Nothing waits for a native event.

- **FlashList v2 2.3.3**, with no size props: until something is measured, every row is estimated at
  200 pt (`MultiTypeAverageWindow(5, 200)`). `startRenderingFromBottom` turns into an initial
  scroll index of the last row. The tracker's offset is set to that row's top, so the second commit
  renders **only row 9,999**. Rows are rendered progressively. Visible ones go first, in batches that
  start at 2. The draw distance (250 pt on iOS, split 30/70) waits for a `requestAnimationFrame`
  after the first paint. Only mounted rows are measured, in a layout effect, and each measurement
  updates the per-type average used for unmeasured rows.
- **Legend List 3.9.4**, with `getFixedItemSize`: the first render walks all 10,000 items and takes
  each size from `getFixedItemSize`, so positions are exact before anything mounts, and rows with a
  known size skip `measure()`. With `initialScrollAtEnd` it renders the real last screen plus a
  250 pt buffer (1.5× above, 0.5× below) in the second commit. Until the initial scroll has landed,
  it keeps those rows in a container at opacity 0. That takes up to 8 frames.
- Neither list can show rows sooner than its second commit plus a UI-thread mount. In React Native
  both run on the JavaScript thread while the UI thread is free.

flyck's `List` already does what applies. Sizes are declared, so nothing is measured. The anchored
first snapshot is laid out at the newest message (round five), and only the rows on screen are bound
before the first frame (12 here, no buffer). What flyck cannot borrow is the thread. In NitroUI,
React renders on the main thread, so the list's work and the screen's first frame share one thread.

### The measurement

`firstRowsSinceJsMs` is kept for continuity. It runs from the bench screen's first render
(`BenchSession` construction) to the first row's layout effect. This round adds, on iOS:

- `firstRowsShownSinceJsMs`: from the same start to the end of the first Core Animation commit after
  which rows cover the whole viewport with the list at its end.
- `firstRowsShownMs`: the same moment, from the driver's launch command, like `coldStartMs`.

The native probe logs `BENCH_FIRST_ROWS` from a `UIUpdateLink` action in the
`afterCATransactionCommit` phase. It is passive (`requiresContinuousUpdates` stays false) and is
switched off once the rows are seen. Two first attempts were wrong, both for flyck only:

- **A display-link tick** saw flyck's rows 280–340 ms after the bench screen's first render, about
  110 ms late. In flyck the screen renders while UIKit is still launching the app, and the main
  thread stays busy after the commit that shows the rows. A tick cannot run until then.
- **A run-loop observer** that waited for the next commit was late for the same reason.

To check the update link, temporary probes inside flyck's list recorded when the list joined the
window and when that commit ended (a post-commit handler). The update link logged 5–9 ms after that
commit in every run. In the React Native apps the screen renders after launch, so the old and new
probes agree within a frame.

The JavaScript start is not the same moment in all three apps either. In flyck the bench screen
renders during launch, before UIKit's first frame. In React Native it renders after the app has
already drawn its first frame, so `…SinceJsMs` leaves that frame's cost out for them. Read
`firstRowsShownMs`, from the launch command, as the end-to-end comparison.

### Where flyck's time went

Temporary marks in JavaScript and Swift, from the bench screen's first render, cold start, medians
of 3 runs (`list-benchmark-v6-checks.jsonl`, check `timeline`):

|       ms | What                                                                                                                                                                                                                                 |
| -------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
|    0 → 6 | `DataList` builds 10,000 rows (`keyExtractor`, `getItemType`, `getFixedItemSize`, `replaceData`)                                                                                                                                     |
|   6 → 14 | Creating the native list: the app's first `UICollectionView`, mostly UIKit's first-use cost                                                                                                                                          |
|  14 → 29 | The rest of the screen's commit, and Yoga                                                                                                                                                                                            |
|  29 → 33 | 10,000 descriptors to Swift (`applySnapshot`)                                                                                                                                                                                        |
|  33 → 50 | The navigation stack's layout effects (`UINavigationBar`, `UINavigationController`), then the passive effects. The apply microtask runs after them                                                                                   |
|  50 → 71 | The first apply: diff and id set (2 ms), anchor placement and the layout switch (4 ms), then 12 binds (4 ms for the first, about 0.4 ms for each other). The first row's layout effect is at 63–66 ms, which is `firstRowsSinceJsMs` |
| 71 → 125 | Other queued main-thread work: timers, scene activation, a first UIKit update                                                                                                                                                        |
|      125 | The stack's deferred update (`DispatchQueue.main.async`) calls `setViewControllers`                                                                                                                                                  |
|      146 | The bench screen, and with it the list, joins the window                                                                                                                                                                             |
|      175 | That commit ends, including the native navigation bar's first SwiftUI render                                                                                                                                                         |
|      182 | The probe logs `BENCH_FIRST_ROWS`                                                                                                                                                                                                    |

The list's own work adds up to about 35 ms: building rows (6), creating the view (8), the
descriptors (4) and the apply (17–21). After joining the window it does nothing more: there is no
second layout pass and no rebind. A Time Profiler trace of a cold launch (`xctrace`, all processes)
agreed. The main thread's samples between the last bind and the commit were main-queue blocks, scene
activation, the navigation update and UIKit's update sequence, and none were in the list.

### What changed

1. **The benchmark measures first rows on screen** (`firstRowsShownSinceJsMs`, `firstRowsShownMs`;
   `BenchNativeProbe` in the three apps, `scripts/run-list-bench.ts`).
2. Nothing in the list. Tried and reverted because the on-screen number did not move. This round
   was measured before the native view moved from `@flyck/ui` to `@flyck/list` (#29); the code is
   the same.
   - **One React commit for the first apply's binds** instead of one `flushSync` per bound row (the
     row's state updates were queued while the native list applied the snapshot and flushed at its
     end, for rows with a declared size). The apply took 17.1 ms (16.7–22.8) against 18.7
     (18.6–20.8), and rows reached the screen at 184 ms (176–293) against 182 (164–184).
     (`batched-binds` in the checks file.)
   - Not for the list, but to size what is left: the navigation stack's deferred update moved from
     `DispatchQueue.main.async` to the run loop's next block phase (`CFRunLoopPerformBlock`).
     `setViewControllers` then ran at 73 ms instead of 125, and rows reached the screen at **156 ms
     (147–158) instead of 182**. UIKit still attaches the screen at its next layout pass. This
     changes when every screen push applies, so it is a NitroUI navigation change to make on its own
     with its own tests, not part of this round (`nav-update-early` in the checks file).

### First rows, every list (all 18 cold launches per list: every scenario starts with one)

Medians, with the interquartile range. `list-benchmark-v6-ios.jsonl`: all three lists interleaved,
3 runs of each scenario, `--max-load 12`. Host load was 3–12 at launch in all but two runs. Those
two saw it reach 46–55 during the run (another checkout's builds) and are kept; they are the 4–6 s
outliers in the ranges below.

| Metric (ms)                                                      | flyck               | FlashList v2        | Legend List         |
| ---------------------------------------------------------------- | ------------------- | ------------------- | ------------------- |
| coldStartMs (launch → first row's layout effect)                 | 2,529 (2,503–2,558) | 2,555 (2,535–2,683) | 2,557 (2,540–2,599) |
| firstRowsSinceJsMs (screen's first render → that effect)         | 70 (67–74)          | 31 (28–33)          | 28 (26–30)          |
| firstRowsShownSinceJsMs (screen's first render → rows on screen) | 226 (205–277)       | 72 (68–80)          | 87 (85–93)          |
| firstRowsShownMs (launch → rows on screen)                       | 2,681 (2,660–2,752) | 2,595 (2,575–2,721) | 2,616 (2,593–2,661) |

`firstRowsShownSinceJsMs` reads higher for flyck in these runs (226) than in the instrumented ones
(182, above). Each launch here also accepts the "Open in…?" alert through the device harness, which
works through accessibility. A trace of such a launch shows accessibility queries, and UIKit loading
its accessibility bundles, on flyck's main thread while its screen is still launching.

### Before → after: the first-rows numbers, old metric against the new one (medians of 3 runs, min–max)

"Before" is what this benchmark reported until now, the first row's layout effect. "After" is the
same launches timed on screen.

| ios · scenario | flyck before → after        | FlashList v2 before → after | Legend List before → after |
| -------------- | --------------------------- | --------------------------- | -------------------------- |
| cold           | 68 (66–72) → 196 (187–216)  | 30 (29–33) → 72 (71–73)     | 30 (28–30) → 90 (86–93)    |
| scroll         | 71 (69–72) → 269 (201–277)  | 30 (28–31) → 69 (67–72)     | 28 (28–29) → 86 (85–91)    |
| fling          | 72 (66–74) → 231 (193–320)  | 32 (31–35) → 72 (71–91)     | 26 (26–31) → 85 (85–94)    |
| slow           | 78 (67–108) → 221 (205–347) | 30 (28–35) → 80 (68–83)     | 26 (26–63) → 89 (66–184)   |
| prepend        | 63 (60–85) → 240 (220–284)  | 9 (7–13) → 45 (44–56)       | 17 (14–19) → 57 (56–88)    |
| append         | 68 (67–79) → 229 (222–298)  | 40 (31–49) → 94 (71–110)    | 27 (22–39) → 93 (77–127)   |

### flyck: round five → round six (same list code)

No list code changed, and the probe's new check is switched off once the rows are seen. Nothing got
worse (round five's "after" column, against this round, medians). Append memory (50 MB against 56)
and slow-scroll CPU (10% against 12.1) read lower with the same code; take that as simulator drift,
not a gain:

| ios · scenario | CPU %       | memory MB | dropped frames | blank frames |
| -------------- | ----------- | --------- | -------------- | ------------ |
| cold           | –           | 42 → 42   | –              | –            |
| scroll         | 21.1 → 20.2 | 50 → 50   | 0 → 0          | 0 → 0        |
| fling          | 19.3 → 19.9 | 69 → 69   | 0 → 1          | 0 → 0        |
| slow           | 12.1 → 10   | 45 → 45   | 2 → 0          | 0 → 0        |
| prepend        | 13.2 → 11.3 | 41 → 42   | 0 → 0          | 0 → 0        |
| append         | 4.8 → 4.1   | 56 → 50   | 2 → 0          | 0 → 0        |

### All scenarios (sixth round; all three lists interleaved, 3 runs)

#### ios · cold (runs: flyck 3, FlashList v2 3, Legend List 3)

| Metric                  | flyck            | FlashList v2     | Legend List      | flyck vs best other |
| ----------------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| memoryMb                | 42 (42–42)       | 38 (38–38)       | 37 (37–37)       | **loses**           |
| coldStartMs             | 2527 (2493–2558) | 2537 (2533–2568) | 2551 (2537–2599) | win/tie             |
| firstRowsSinceJsMs      | 68 (66–72)       | 30 (29–33)       | 30 (28–30)       | **loses**           |
| firstRowsShownSinceJsMs | 196 (187–216)    | 72 (71–73)       | 90 (86–93)       | **loses**           |
| firstRowsShownMs        | 2671 (2623–2677) | 2581 (2575–2606) | 2614 (2593–2661) | **loses**           |

#### ios · scroll (runs: flyck 3, FlashList v2 3, Legend List 3)

| Metric                  | flyck            | FlashList v2     | Legend List      | flyck vs best other |
| ----------------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg                | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiFpsMin                | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiDroppedFrames         | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| nativeBlankFrames       | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| cpuPercent              | 20.2 (20.1–21.1) | 27.3 (26.7–27.3) | 33.8 (33.8–34.4) | win/tie             |
| memoryMb                | 50 (50–50)       | 59 (59–59)       | 59 (59–60)       | win/tie             |
| coldStartMs             | 2544 (2488–2611) | 2535 (2528–2542) | 2540 (2521–2556) | **loses**           |
| firstRowsSinceJsMs      | 71 (69–72)       | 30 (28–31)       | 28 (28–29)       | **loses**           |
| firstRowsShownSinceJsMs | 269 (201–277)    | 69 (67–72)       | 86 (85–91)       | **loses**           |
| firstRowsShownMs        | 2752 (2617–2809) | 2572 (2569–2583) | 2597 (2578–2619) | **loses**           |

#### ios · fling (runs: flyck 3, FlashList v2 3, Legend List 3)

| Metric                  | flyck            | FlashList v2     | Legend List      | flyck vs best other |
| ----------------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg                | 60 (59.9–60)     | 56 (55.1–56.7)   | 60 (60–60)       | win/tie             |
| uiFpsMin                | 59 (59–60)       | 51.1 (45–53)     | 60 (60–60)       | **loses**           |
| uiDroppedFrames         | 1 (0–2)          | 108 (90–135)     | 0 (0–0)          | **loses**           |
| nativeBlankFrames       | 0 (0–0)          | 123 (111–130)    | 0 (0–1)          | win/tie             |
| cpuPercent              | 19.9 (19.4–20.1) | 44.5 (43.4–46.7) | 29.5 (29.4–29.5) | win/tie             |
| memoryMb                | 69 (69–69)       | 61 (59–62)       | 53 (53–53)       | **loses**           |
| coldStartMs             | 2504 (2503–2538) | 2699 (2490–2911) | 2575 (2558–2614) | win/tie             |
| firstRowsSinceJsMs      | 72 (66–74)       | 32 (31–35)       | 26 (26–31)       | **loses**           |
| firstRowsShownSinceJsMs | 231 (193–320)    | 72 (71–91)       | 85 (85–94)       | **loses**           |
| firstRowsShownMs        | 2695 (2630–2752) | 2736 (2530–2970) | 2634 (2617–2677) | **loses**           |

#### ios · slow (runs: flyck 3, FlashList v2 3, Legend List 3)

| Metric                  | flyck            | FlashList v2     | Legend List      | flyck vs best other |
| ----------------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg                | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiFpsMin                | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiDroppedFrames         | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| nativeBlankFrames       | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| cpuPercent              | 10 (9–11.2)      | 14.1 (11.7–14.2) | 13.8 (12–15.7)   | win/tie             |
| memoryMb                | 45 (45–45)       | 42 (42–42)       | 42 (42–43)       | **loses**           |
| coldStartMs             | 2532 (2490–3772) | 2561 (2557–2683) | 2558 (2548–6418) | win/tie             |
| firstRowsSinceJsMs      | 78 (67–108)      | 30 (28–35)       | 26 (26–63)       | **loses**           |
| firstRowsShownSinceJsMs | 221 (205–347)    | 80 (68–83)       | 89 (66–184)      | **loses**           |
| firstRowsShownMs        | 2675 (2628–4011) | 2609 (2609–2721) | 2611 (2598–6539) | **loses**           |

#### ios · prepend (runs: flyck 3, FlashList v2 3, Legend List 3)

| Metric                  | flyck            | FlashList v2     | Legend List      | flyck vs best other |
| ----------------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg                | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiFpsMin                | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiDroppedFrames         | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| nativeBlankFrames       | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| cpuPercent              | 11.3 (11–12.5)   | 19.4 (19.3–20.4) | 17.2 (17–17.8)   | win/tie             |
| memoryMb                | 42 (41–42)       | 55 (55–56)       | 49 (49–49)       | win/tie             |
| coldStartMs             | 2522 (2517–4497) | 2545 (2525–2560) | 2551 (2528–2557) | win/tie             |
| firstRowsSinceJsMs      | 63 (60–85)       | 9 (7–13)         | 17 (14–19)       | **loses**           |
| firstRowsShownSinceJsMs | 240 (220–284)    | 45 (44–56)       | 57 (56–88)       | **loses**           |
| firstRowsShownMs        | 2699 (2677–4696) | 2594 (2557–2595) | 2589 (2567–2631) | **loses**           |
| prepends                | 2 (2–2)          | 1 (1–1)          | 2 (2–2)          |                     |

#### ios · append (runs: flyck 3, FlashList v2 3, Legend List 3)

| Metric                  | flyck            | FlashList v2     | Legend List      | flyck vs best other |
| ----------------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg                | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiFpsMin                | 60 (59.7–60)     | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiDroppedFrames         | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| nativeBlankFrames       | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| cpuPercent              | 4.1 (4–4.3)      | 6.2 (5.2–6.6)    | 5.3 (5–5.3)      | win/tie             |
| memoryMb                | 50 (50–50)       | 46 (46–47)       | 49 (49–50)       | **loses**           |
| coldStartMs             | 2530 (2498–4447) | 2826 (2552–2976) | 2630 (2514–2919) | win/tie             |
| firstRowsSinceJsMs      | 68 (67–79)       | 40 (31–49)       | 27 (22–39)       | **loses**           |
| firstRowsShownSinceJsMs | 229 (222–298)    | 94 (71–110)      | 93 (77–127)      | **loses**           |
| firstRowsShownMs        | 2684 (2660–4666) | 2880 (2592–3037) | 2718 (2580–2974) | win/tie             |
| pinnedAfterAppend       | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       |                     |

### What's still left

- **The navigation stack.** In a flyck app, a screen's rows can be ready before the screen is in the
  window. `HybridNavigationStack` applies a commit's children with `DispatchQueue.main.async`, so
  `setViewControllers` waits behind whatever the main queue holds, about 55 ms here. UIKit then
  attaches the screen at its next layout pass, and that commit also renders the native navigation
  bar (SwiftUI inside UIKit) for the first time. Running the update in the run loop's next block
  phase saved 26 ms. Attaching the screen in the same pass might save more. Both are changes to
  NitroUI's navigation; see the experiment above.
- **The list's own 35 ms**, all on the main thread before the first frame:
  - 10,000 rows built and sent to Swift: about 12 ms of O(n) work. The React Native lists do theirs
    on the JavaScript thread.
  - The app's first `UICollectionView`: about 8 ms.
  - Twelve row renders: about 14 ms.

  Batching the renders saved 2 ms. Building and sending rows only for the screen's window would
  need the native list to take a total size and an anchor without the rows, which is a larger
  change than this round's gain allows.

- **Unmatched starting points.** flyck renders the bench screen during UIKit's launch; the React
  Native apps render theirs after their first frame. Compare `firstRowsShownMs` across lists, not
  the `…SinceJsMs` figures.
- **Android** has no on-screen first-rows metric yet; its probe still reports frames and blank
  area only.
- **As in round five:** memory in cold, fling, slow and append (42–69 MB against 37–61). In the
  fling, 1 dropped frame and a 59 fps floor, against Legend List's 0 and 60.

## Fifth round (2026-12-11): the emulator settled, and what the losses are made of

**Short version.** Most of round four's Android regression was the emulator, not Nitro UI 0.6.0
or the list. Cold-booted, flyck's Android slow scroll drops 29–33 frames instead of 91, prepend
47–66 instead of 141, and the FlashList-style scroll 73–148 instead of 210, back near round three's
numbers on Nitro UI 0.4.0. With the FlashList-style scroll now inside the other two lists' spread,
what still loses on Android is slow scroll and prepend. Traces show why: flyck moves the list every
vsync, the React Native apps step it from their JS thread at about 30 Hz, and on this single-core
emulator with a CPU renderer, each frame costs the RenderThread about 10 ms for any list. Legend
List costs the same per frame in its own fast scroll. The memory gap is the runtime's mapped code
(31 MB against 21), not the list. On iOS, one change landed: an anchored list (a chat opening at
its newest message) is now laid out at its anchor first, so it no longer binds 13 rows at the top
of the conversation before the 12 it shows. On the iOS simulator that cut cold-start memory from 46
to 42 MB and append memory from 60 to 56 MB. Time to first rows reads 2–5 ms later, because the
first row bound is now one on screen, not row 0. One JavaScript change cut Android append memory by
1.2 MB: `DataList` no longer copies every row for each appended message.

### Method changes

- **The Android emulator was cold-booted** (`fastboot.forceColdBoot=yes` for one boot) before any
  run. It had been up for 3½ days. Same AVD as before (`Medium_Phone_API_37.0`, emulator-5554): one
  vCPU (`hw.cpu.ncore=1`), SwiftShader as the GPU, so the RenderThread rasterizes on the CPU.
- **iOS ran on a new simulator** of the same model and OS (`flyck-list-bench`, iPhone 18 Pro,
  iOS 27.2), because another task held the round-four simulators. Its absolute numbers differ a
  little from FD52's (time to first rows reads 55–73 ms for flyck before the change, against 38–68
  in round four), so compare within this round.
- **One device at a time, host load recorded.** Another checkout's native builds pushed the host's
  load average past 50 during this round, and a run under that load read 2 fps for every list. The
  driver now records `hostLoad` (the 1-minute load average) with each run and takes `--max-load N`,
  which waits before each launch until the load is below N. The iOS runs used `--max-load 12`;
  their load stayed at 2–6 (median 3–4). The Android reference ran before the option existed, while
  the host was quiet; the one run made under load was discarded.
- Data: `list-benchmark-v5-android.jsonl` (all three lists, interleaved, 3 runs),
  `list-benchmark-v5-checks.jsonl` (flyck alone right after the cold boot),
  `list-benchmark-v5-ios-before.jsonl` (flyck on `main`) and `list-benchmark-v5-ios.jsonl` (this
  round's flyck with the other two lists, interleaved).

### The emulator, settled (flyck alone, 3 runs, medians and min–max)

| android · metric          | R3 (0.4.0)    | R4 (0.6.0, emulator up for days) | R5 (0.6.0, cold-booted) |
| ------------------------- | ------------- | -------------------------------- | ----------------------- |
| slow · uiDroppedFrames    | 31 (29–39)    | 91 (80–96)                       | 29 (19–46)              |
| prepend · uiDroppedFrames | 33 (32–39)    | 141 (101–171)                    | 66 (28–109)             |
| scroll · uiDroppedFrames  | 86 (80–123)   | 210 (174–225)                    | 73 (72–97)              |
| scroll · memoryMb         | 115 (115–115) | 85.7 (85.5–87)                   | 86.3 (85.8–86.4)        |

The same build gave both the R4 and the R5 numbers, so neither Nitro UI 0.6.0 nor round four's list
changes caused the slow and prepend regression. Round four's memory win stays.

### Why Android slow scroll and prepend still lose

A `top -H` sample during the slow scroll put flyck's RenderThread at 47% of the core and its UI
thread at 2%. For Legend List, the RenderThread used 7%. An atrace of 5 s of the same scroll:

| 5 s of slow scroll                                   | flyck    | Legend List | FlashList v2 |
| ---------------------------------------------------- | -------- | ----------- | ------------ |
| frames drawn                                         | 279      | 165         | 163          |
| RenderThread "flush commands", total                 | 2,670 ms | 351 ms      | 408 ms       |
| "flush commands" per frame                           | 9.6 ms   | 2.1 ms      | 2.5 ms       |
| UI thread `Choreographer#doFrame`, total             | 2,573 ms | 406 ms      | 345 ms       |
| of which waiting on the RenderThread (`postAndWait`) | 2,210 ms | 233 ms      | 201 ms       |

flyck draws a new scroll position on every vsync. The React Native apps' JS thread steps the scroll
at about 33 Hz, so they draw half as many frames, and with the single core less contended, each
frame rasterizes faster. It is not flyck's content. In the FlashList-style scroll, where Legend
List also draws on almost every vsync (262 frames in 5 s), its frames cost 9.8 ms each, the same as
flyck's 8.9 ms, and its UI thread waits on the RenderThread just the same. The frames flyck drops
are UI-thread frames spent in that wait, not row binds: a temporary bind probe counted 3–8 binds a
second, nearly all under 1.5 ms and all of them done ahead by render-ahead, and `scrollToOffset`
averaging 0.1–0.3 ms. Moving the list at 30 Hz would win this benchmark and make a real device look
worse, so nothing changed.

### Why memory still loses

`dumpsys meminfo` after a slow scroll, flyck against Legend List: Code 31.6 MB against 21.6, Private
Other 14.2 against 11.3, Native Heap 17.5 against 22.3, Java Heap 4.8 against 4.2. The list's own
heaps grow during the scroll about as much as Legend List's do (Native Heap +4.9 MB against +7.2).
The gap is the Nitro UI runtime's mapped code and data, as in round three.

### What changed

1. **iOS: an anchored first snapshot is laid out at its anchor.** `FlyckCollectionView.apply`
   places the content offset that the anchor asks for (`anchoredOffset`) before the first layout
   pass, using the declared sizes. Before, UIKit laid the 10,000 rows out at offset 0, bound the 13
   oldest rows (a React render each), and only then did `layoutSubviews` scroll to the anchor.
   Temporary probes in the list showed the first snapshot binding rows 0–12, then 9988–9999 after
   the jump; now it binds 9988–9999 only, and the cold start holds 12 cells instead of 25. Measured
   on iOS (tables below) before change 3 existed.
2. **The benchmark driver records host load** (`hostLoad`) and takes `--max-load`.
3. **JavaScript: `DataList` no longer copies its rows for each appended message.** It kept a copy of
   every row next to the data source's own, read only to find the `initialScrollIndex` row, and a
   message appended to the 10,000-row chat copied all of them again. Android append, three
   alternating runs of each build on the cold-booted emulator: 83.1 (82.8–83.4) → 81.9 (81.8–82.1) MB,
   with 0 dropped frames and 3.2% CPU either way. Prepend did not change (68 → 68.3 MB). Measured on
   Android only.

Tried and reverted, because no number moved:

- `React.memo` on the renderer's `ListSlot`, so that a new cell re-renders only its own portal:
  bind #1 to all rows laid out stayed at 9.3 ms on a cold start.
- Skipping the Swift duplicate-id set when a snapshot removes no rows (JavaScript's
  `ListDataSource` already rejects duplicate keys): the first apply's preparation went from 1.9 ms
  to 1.6–1.8 ms, inside its run-to-run spread.
- Holding back the scroll event that placing the anchor sends before the first layout, to win back
  the 2–5 ms of time to first rows: 6 alternating cold starts read 71 (68–77) ms against 66 (64–74)
  before the change, no better than without it.
- Android: rewriting the row-edge arrays (`declaredStarts`) in place, with spare capacity, instead
  of copying 2 × 10,001 values for each appended row. Append memory went up, 81.9 → 83.9 MB: the
  Java heap was not what grew.

### Before → after on iOS (flyck alone before, all three interleaved after; medians of 3 runs, min–max)

The "before" runs came first and the "after" runs about 30 minutes later, on the same simulator. To
rule out drift, both builds were also installed in turn for 6 alternating rounds of cold and slow
(`ios-alternating-*` in the checks file):

| ios · metric              | before       | after        |
| ------------------------- | ------------ | ------------ |
| cold · memoryMb           | 45.5 (45–46) | 42 (42–42)   |
| cold · firstRowsSinceJsMs | 66.5 (64–70) | 69 (66–71)   |
| slow · memoryMb           | 46 (46–46)   | 45 (45–45)   |
| slow · firstRowsSinceJsMs | 63.5 (63–69) | 66.5 (63–71) |

#### ios · cold (runs: flyck before 3, flyck after 3, FlashList v2 3, Legend List 3)

| Metric             | flyck before     | flyck after      | FlashList v2     | Legend List      | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| memoryMb           | 46 (45–46)       | 42 (42–42)       | 38 (37–38)       | 37 (36–37)       | **loses**           |
| coldStartMs        | 2556 (2525–2692) | 2506 (2472–2534) | 2540 (2465–4179) | 2539 (2478–4195) | win/tie             |
| firstRowsSinceJsMs | 73 (70–107)      | 68 (67–69)       | 29 (26–38)       | 26 (25–30)       | **loses**           |

#### ios · scroll (runs: flyck before 3, flyck after 3, FlashList v2 3, Legend List 3)

| Metric             | flyck before     | flyck after      | FlashList v2     | Legend List      | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiFpsMin           | 60 (59–60)       | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiDroppedFrames    | 0 (0–1)          | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| cpuPercent         | 21.5 (18–21.6)   | 21.1 (21–21.4)   | 28 (27.8–28)     | 35.6 (35.5–35.8) | win/tie             |
| memoryMb           | 51 (50–51)       | 50 (50–50)       | 58 (58–59)       | 60 (60–60)       | win/tie             |
| coldStartMs        | 2495 (2487–2503) | 2489 (2487–2500) | 2460 (2456–2483) | 2489 (2486–2564) | **loses**           |
| firstRowsSinceJsMs | 66 (60–68)       | 68 (66–72)       | 26 (25–30)       | 36 (30–45)       | **loses**           |

#### ios · fling (runs: flyck before 3, flyck after 3, FlashList v2 3, Legend List 3)

| Metric             | flyck before     | flyck after      | FlashList v2     | Legend List      | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 60 (60–60)       | 60 (60–60)       | 56.4 (55.9–57.1) | 60 (60–60)       | win/tie             |
| uiFpsMin           | 60 (60–60)       | 60 (60–60)       | 52 (50–52)       | 60 (60–60)       | win/tie             |
| uiDroppedFrames    | 0 (0–0)          | 0 (0–0)          | 101 (79–114)     | 0 (0–0)          | win/tie             |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 129 (124–131)    | 0 (0–1)          | win/tie             |
| cpuPercent         | 19.2 (19–19.2)   | 19.3 (19.2–19.4) | 44.2 (44–44.8)   | 29.4 (29.4–29.6) | win/tie             |
| memoryMb           | 69 (69–69)       | 69 (69–69)       | 59 (59–59)       | 54 (53–57)       | **loses**           |
| coldStartMs        | 2503 (2501–2505) | 2513 (2495–2527) | 2548 (2502–2551) | 2487 (2472–2544) | **loses**           |
| firstRowsSinceJsMs | 64 (61–65)       | 73 (70–74)       | 34 (28–36)       | 26 (18–34)       | **loses**           |

#### ios · slow (runs: flyck before 3, flyck after 3, FlashList v2 3, Legend List 3)

| Metric             | flyck before     | flyck after      | FlashList v2     | Legend List      | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 59.8 (59.8–59.9) | 59.9 (59.9–60)   | 60 (60–60)       | 60 (60–60)       | **loses**           |
| uiFpsMin           | 58 (58–59)       | 58 (58–60)       | 60 (60–60)       | 60 (60–60)       | **loses**           |
| uiDroppedFrames    | 3 (1–3)          | 2 (0–2)          | 0 (0–0)          | 0 (0–0)          | **loses**           |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| cpuPercent         | 12.3 (12–12.3)   | 12.1 (11.9–12.3) | 16.3 (16.1–16.4) | 16.8 (16.2–18.3) | win/tie             |
| memoryMb           | 46 (46–46)       | 45 (45–45)       | 42 (42–42)       | 42 (42–43)       | **loses**           |
| coldStartMs        | 2484 (2468–2509) | 2488 (2478–2488) | 2508 (2486–2528) | 2470 (2425–2517) | **loses**           |
| firstRowsSinceJsMs | 65 (64–67)       | 68 (66–68)       | 32 (25–53)       | 19 (19–21)       | **loses**           |

#### ios · prepend (runs: flyck before 3, flyck after 3, FlashList v2 3, Legend List 3)

| Metric             | flyck before     | flyck after      | FlashList v2     | Legend List      | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 59.9 (59.9–59.9) | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiFpsMin           | 58 (58–58)       | 60 (59.3–60)     | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiDroppedFrames    | 2 (2–2)          | 0 (0–1)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| cpuPercent         | 13.6 (13.6–13.7) | 13.2 (12.7–13.2) | 21.9 (21.9–22)   | 19.5 (19.5–19.6) | win/tie             |
| memoryMb           | 42 (41–42)       | 41 (41–42)       | 55 (55–55)       | 49 (49–49)       | win/tie             |
| coldStartMs        | 2481 (2478–2482) | 2483 (2450–2669) | 2512 (2441–2516) | 2478 (2447–2489) | **loses**           |
| firstRowsSinceJsMs | 55 (51–56)       | 60 (58–61)       | 10 (10–13)       | 32 (7–38)        | **loses**           |
| prepends           | 2 (2–2)          | 2 (2–2)          | 1 (0–1)          | 2 (2–2)          |                     |

#### ios · append (runs: flyck before 3, flyck after 3, FlashList v2 3, Legend List 3)

| Metric             | flyck before     | flyck after      | FlashList v2     | Legend List      | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiFpsMin           | 59 (59–60)       | 58 (58–58)       | 60 (60–60)       | 60 (60–60)       | **loses**           |
| uiDroppedFrames    | 2 (0–2)          | 2 (2–2)          | 0 (0–0)          | 0 (0–0)          | **loses**           |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| cpuPercent         | 4.9 (4.7–4.9)    | 4.8 (4.8–4.9)    | 7.7 (7.1–7.8)    | 5.9 (5.2–6.2)    | win/tie             |
| memoryMb           | 60 (60–60)       | 56 (56–56)       | 46 (46–46)       | 49 (49–49)       | **loses**           |
| coldStartMs        | 2498 (2489–2506) | 2494 (2482–2498) | 2546 (2486–2555) | 2500 (2477–2575) | win/tie             |
| firstRowsSinceJsMs | 61 (60–64)       | 68 (67–69)       | 31 (30–34)       | 26 (24–28)       | **loses**           |
| pinnedAfterAppend  | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       |                     |

### Android reference (cold-booted emulator-5554, all three interleaved, 3 runs)

#### android · cold (runs: flyck 3, FlashList v2 3, Legend List 3)

| Metric             | flyck            | FlashList v2     | Legend List      | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ------------------- |
| memoryMb           | 65.4 (65.3–66.3) | 63.2 (63.1–68.3) | 62.4 (61.5–62.4) | **loses**           |
| coldStartMs        | 664 (598–826)    | 1349 (1300–1487) | 1293 (1268–1403) | win/tie             |
| firstRowsSinceJsMs | 45 (31–53)       | 69 (55–69)       | 141 (109–227)    | win/tie             |

#### android · scroll (runs: flyck 3, FlashList v2 3, Legend List 3)

| Metric             | flyck            | FlashList v2     | Legend List      | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 58.4 (57.5–58.8) | 58.5 (56.9–59.3) | 58.7 (55.7–59.3) | **loses**           |
| uiFpsMin           | 50.1 (38.3–54.1) | 43.3 (35.4–55.1) | 45.2 (24.2–54.1) | win/tie             |
| uiDroppedFrames    | 148 (107–228)    | 133 (60–279)     | 118 (61–394)     | **loses**           |
| gfxP90Ms           | 40 (40–42)       | 40 (34–46)       | 38 (34–53)       | **loses**           |
| nativeBlankFrames  | 0 (0–0)          | 147 (133–158)    | 2 (1–2)          | win/tie             |
| cpuPercent         | 52.1 (51.2–52.2) | 46.4 (46.4–47.3) | 52.5 (50.3–53.1) | **loses**           |
| memoryMb           | 85.5 (84.6–85.5) | 120 (119–124)    | 110 (106–111)    | win/tie             |
| coldStartMs        | 635 (617–1067)   | 1297 (1263–1448) | 1263 (1229–1320) | win/tie             |
| firstRowsSinceJsMs | 31 (30–90)       | 163 (137–179)    | 141 (106–334)    | win/tie             |

#### android · fling (runs: flyck 3, FlashList v2 3, Legend List 3)

| Metric             | flyck            | FlashList v2     | Legend List      | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiFpsMin           | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiDroppedFrames    | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| gfxP90Ms           | 23 (18–25)       | 25 (25–26)       | 25 (25–26)       | win/tie             |
| nativeBlankFrames  | 0 (0–0)          | 544 (459–554)    | 509 (468–509)    | win/tie             |
| cpuPercent         | 27.8 (27.6–28.2) | 34.5 (34.2–35.1) | 24.3 (23.2–25.2) | **loses**           |
| memoryMb           | 82.9 (82.3–83.4) | 117 (115–124)    | 137 (135–137)    | win/tie             |
| coldStartMs        | 595 (592–834)    | 1384 (1369–1446) | 1254 (1207–1304) | win/tie             |
| firstRowsSinceJsMs | 31 (30–40)       | 101 (91–108)     | 74 (49–127)      | win/tie             |

#### android · slow (runs: flyck 3, FlashList v2 3, Legend List 3)

| Metric             | flyck            | FlashList v2     | Legend List      | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 59.3 (58.6–59.3) | 60 (59.9–60)     | 60 (60–60)       | **loses**           |
| uiFpsMin           | 54.1 (54.1–55.1) | 60 (58–60)       | 60 (60–60)       | **loses**           |
| uiDroppedFrames    | 33 (31–61)       | 0 (0–5)          | 0 (0–0)          | **loses**           |
| gfxP90Ms           | 34 (34–40)       | 19 (18–27)       | 19 (18–19)       | **loses**           |
| nativeBlankFrames  | 0 (0–0)          | 49 (47–49)       | 0 (0–0)          | win/tie             |
| cpuPercent         | 49.1 (48.6–51)   | 11.3 (10–14)     | 13 (11.6–13.6)   | **loses**           |
| memoryMb           | 75.9 (75.8–75.9) | 67.6 (67.4–67.9) | 67.1 (66.9–67.2) | **loses**           |
| coldStartMs        | 616 (595–619)    | 1336 (1281–1459) | 1301 (1222–1320) | win/tie             |
| firstRowsSinceJsMs | 32 (32–38)       | 115 (75–237)     | 126 (63–216)     | win/tie             |

#### android · prepend (runs: flyck 3, FlashList v2 3, Legend List 3)

| Metric             | flyck            | FlashList v2     | Legend List      | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 59.3 (59.2–59.5) | 60 (59.9–60)     | 59.9 (59.8–60)   | **loses**           |
| uiFpsMin           | 55 (48.2–55.2)   | 60 (59–60)       | 59 (53.1–60)     | **loses**           |
| uiDroppedFrames    | 47 (35–49)       | 0 (0–2)          | 4 (0–9)          | **loses**           |
| gfxP90Ms           | 34 (32–34)       | 19 (18–19)       | 19 (19–19)       | **loses**           |
| nativeBlankFrames  | 0 (0–0)          | 46 (42–47)       | 0 (0–0)          | win/tie             |
| cpuPercent         | 47 (46.7–47.1)   | 18.5 (16.6–19.4) | 18 (17.5–18.2)   | **loses**           |
| memoryMb           | 68.1 (67.9–68.3) | 77.4 (77.2–77.7) | 73.9 (73.7–73.9) | win/tie             |
| coldStartMs        | 620 (588–632)    | 1228 (1017–1283) | 1308 (1296–1427) | win/tie             |
| firstRowsSinceJsMs | 14 (13–15)       | 24 (13–28)       | 56 (28–160)      | win/tie             |
| prepends           | 2 (2–2)          | 1 (1–1)          | 2 (2–2)          |                     |

#### android · append (runs: flyck 3, FlashList v2 3, Legend List 3)

| Metric             | flyck            | FlashList v2     | Legend List      | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 60 (60–60)       | 60 (60–60)       | 60 (59.9–60)     | win/tie             |
| uiFpsMin           | 60 (60–60)       | 60 (60–60)       | 59 (55.1–60)     | win/tie             |
| uiDroppedFrames    | 0 (0–0)          | 0 (0–0)          | 1 (0–12)         | win/tie             |
| gfxP90Ms           | 20 (19–20)       | 25 (24–25)       | 25 (24–25)       | win/tie             |
| nativeBlankFrames  | 0 (0–0)          | 1725 (1725–1725) | 0 (0–0)          | win/tie             |
| cpuPercent         | 3.2 (2.4–3.3)    | 13.1 (13–13.2)   | 12.5 (12.5–12.5) | win/tie             |
| memoryMb           | 84.4 (83.9–84.5) | 67.6 (64.6–67.7) | 73.1 (73–73.1)   | **loses**           |
| coldStartMs        | 900 (615–1066)   | 1310 (1217–1376) | 1336 (1291–1352) | win/tie             |
| firstRowsSinceJsMs | 59 (37–65)       | 99 (63–210)      | 61 (42–102)      | win/tie             |
| pinnedAfterAppend  | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       |                     |

### Which list wins where (fifth round)

- **flyck:** no blank area on screen (native probe) in any scenario on either platform. The lowest
  CPU on iOS in every scenario with motion (scroll 21% against 28–36, fling 19% against 29–44, slow 12%
  against 16–17, prepend 13% against 20–22). The lowest memory after Android scroll, fling and prepend
  (85.5, 82.9 and 68.1 MB against 106–137 and 74–77) and iOS scroll and prepend (50 and 41 against
  58–60 and 49–55). Android append (0 dropped frames, 3.2% CPU against 12.5–13.1). Android cold start
  (664 ms against 1,293–1,349) and Android time to first rows.
- **Legend List:** iOS time to first rows (19–36 ms), Android slow scroll and prepend (0 and 4 dropped
  frames), the lowest Android cold-start memory (62.4 MB) and the lowest Android fling CPU (24.3%).
- **FlashList v2:** the lowest append memory on both platforms (Android 67.6 MB, iOS 46) and the fewest
  Android prepend drops (0). It also shows the most blank area: 147 frames in the Android scroll, 544
  in the fling and 1,725 in the append, 129 in the iOS fling, where it also drops 101 frames.

### What still loses (fifth round)

- **Android slow scroll and prepend frames** (33 and 47 dropped against 0–4; CPU 47–49% against
  11–19%). This is the emulator's renderer at flyck's frame rate, as traced above. On a device with a
  GPU it should not show; this round had none to check.
- **Android FlashList-style scroll** is now within the spread of the other two (148, 107–228, against
  118–133, 60–394). Its CPU is 52% against 46–53.
- **Memory in Android cold, slow and append, and iOS cold, fling, slow and append** (Android append 81.9
  against 67.6–73.1 after this round's change, iOS append 56 against 46–49, iOS cold 42 against 37–38).
  Mostly the Nitro UI runtime's mapped code. Through the Android append, anonymous memory (where the
  Hermes heap lives; "Unknown" in `dumpsys meminfo`) also grows more than Legend List's: +15 MB
  against +11.
- **iOS time to first rows** (60–73 ms against 10–36 on this simulator; this round's change added 2–5 ms).
  The list's own work before the first bind is small: about 3 ms to hand 10,000 descriptors to Swift
  and 2 ms to prepare the first apply. Most of the rest is the screen's React commit and Yoga layout,
  and a gap of about 20 ms between the commit's layout effects and the microtask that applies the
  snapshot, which runs after the passive effects.
- **iOS slow and append: 2 dropped frames against 0**, unchanged.

## Fourth round (2026-12-10): Nitro UI 0.6.0, six devices in parallel

**Short version.** On iOS, round four kept every round-three result and improved on it. flyck used
the least CPU of the three lists in every scenario with motion (scroll 19% against 36–43%, fling 37%
against 47–61%), and its slow, prepend and append drops went down to 0–2 frames. The prepend fix
cut flyck's prepend drops from 4 to 1, with no blank frame. On Android, the dropped-cell release cut
flyck's memory after the scroll and the fling to the lowest of the three lists (scroll 86 MB
against 109–120, fling 83 against 117–142, run alone). Append stayed far ahead when six devices
competed for the host (6 dropped frames against 327–374). **flyck still loses** on Android slow,
prepend and FlashList-style scroll frames, on memory in cold, slow and append on both platforms, and
on in-app time to first rows on iOS. Read the reasons in "What still loses, and why".

**Versions.** flyck's `List` on Nitro UI 0.6.0 with this round's changes. FlashList 2.3.3 and Legend
List 3.9.4 (the latest stable releases on npm on 2026-12-10) in their apps, both moved from React
Native 0.88.1 to **0.89.0** (released 2026-12-09) for this run. The flyck app was built from
this round on `perf/nitro-ui-0.6` before the styling, framework re-render and docs branches merged
into it. Those change styling and navigation, not the list code these scenarios exercise.

**Devices.** Three iPhone 18 Pro simulators (iOS 27.2: `FD52BD4A`, `5F847980`, `8A6E3036`) and three
Android 17 emulators (`emulator-5554` on AVD `Medium_Phone_API_37.0`, and two clones of its config
on ports 5560 and 5562), all on one Mac. One `scripts/run-list-bench.ts` driver per device ran in
parallel, each on its own port (`--port`). Every device ran all three lists, interleaved per run,
for 3 runs. That gives **9 runs per list per scenario per platform**. Every row in
`list-benchmark-v4-{ios,android}.jsonl` names its device.

**Contention changes the absolute numbers.** Six devices on one host is much heavier than round
three's single device. The Android emulators render on the CPU (`hw.gpu.mode = lavapipe`), so they
suffer most. In the parallel run, Android scroll, fling, slow and prepend dropped 630–2,360 frames
for **every** list, against 0–86 in round three. iOS fling dropped 170–410 for every list, and iOS
cold starts took a median of 6–7 s instead of 2.4 s. Interleaving spreads this load evenly across the lists, so
the tables below are a fair comparison _within_ round four. They do not compare with round three for
those scenarios. Two checks ran with less load, and are recorded in `list-benchmark-v4-checks.jsonl`:

- **The standout device, run again alone.** `emulator-5554` was 10–20% faster than its two clones
  for all three lists alike (scroll: flyck 2,062 dropped frames against 2,173 and 2,220; FlashList
  1,801 against 1,694 and 1,523). It was rerun alone with every other device idle, 3 runs. That
  rerun is the Android low-load reference below. The three iOS simulators agreed within a few
  percent, so none was rerun. FD52 was run alone for cold, fling and scroll as an iOS low-load
  reference.
- **Android A/B, level 2 against round four,** on `emulator-5554` alone. The flyck app was built
  with `perf/nitro-ui-0.6`'s Android list sources, and the two builds were installed in turn, 3
  rounds of slow, prepend and scroll each.

### What changed

1. **Android: dropped cells release their React content.** A `RecycledViewPool` subclass notices
   when it drops a cell and tells the JavaScript `List` to release it. The renderer is called with
   index -1, and the patched `List.tsx` deletes that slot (`patches/nitro-ui-renderer@0.6.0.patch`).
   Pools keep 8 spare cells per type instead of 5. Before this, every cell id native had ever bound
   kept a portal, a React tree and native views until its row left the data. That was 1,535 live
   Views after the scroll scenario, against 113 at cold start.
2. **Android: render-ahead keeps pace.** Past the frame budget, render-ahead now binds until the rows
   it has bound cover the distance scrolled since it last ran, instead of exactly one row per frame.
   FlashList's scroll pattern brings in about two rows per frame.
3. **Android: unchanged binds skip JavaScript.** A cell asked to show the item it already shows, at
   the same version and size, does not render again. Removing rows bumps an epoch that turns the skip
   off until the next bind. This relies on two things: an item's version changes whenever its
   content does, and JavaScript deletes a slot only for removed rows. The same skip on iOS had no
   measurement behind it, so it was removed.
4. **iOS: the reading position is placed inside the batch update.** UIKit then lays a prepend out at
   the final offset. Before, it laid the update out at the old offset first, bound a screenful of the
   new page (about 20 ms per page), and `restore()` then scrolled away from those rows.

The per-cell rebind, the one-row append path (`snapshot.inserted` / `applySnapshotChanges`) and the
`ListDataSource` changes came over in level 2 (`perf/nitro-ui-0.6`). `FlyckList.nitro.ts` still
carries every method of 0.6.0's `ListView` spec with the same signatures, plus flyck's additions.

### Android A/B: level 2 against round four (emulator-5554 alone, 3 interleaved rounds)

| Scenario · metric         | level 2 (0.6.0)   | round four       |
| ------------------------- | ----------------- | ---------------- |
| scroll · uiDroppedFrames  | 221 (214–308)     | 222 (195–230)    |
| scroll · memoryMb         | 117 (116.9–117.6) | 85.7 (85.7–86.7) |
| slow · uiDroppedFrames    | 95 (91–146)       | 91 (76–106)      |
| slow · uiFpsMin           | 49.2 (42.6–51)    | 51.1 (47.2–52.1) |
| prepend · uiDroppedFrames | 129 (112–252)     | 113 (111–118)    |
| prepend · uiFpsMin        | 46.2 (37.4–51.1)  | 51.1 (48.2–51.1) |
| prepend · memoryMb        | 69.3 (69–69.3)    | 68.7 (68.3–68.8) |

Round four takes 31 MB off the scroll. Its frames are equal or a little better, with a tighter
spread. Both builds drop far more frames in slow and prepend than round three's 31 and 33. That is
not this round's code. The level-2 build shows the same numbers, so the cause is Nitro UI 0.6.0 or
this emulator's current state (it has run for days, on the CPU renderer). This run cannot separate
the two, because no 0.4.0 build ran on today's emulator.

### Low-load references (one device at a time, 3 runs each)

| Platform · scenario · metric        | flyck R3 (0.4.0) | flyck R4 (0.6.0) | FlashList v2     | Legend List      |
| ----------------------------------- | ---------------- | ---------------- | ---------------- | ---------------- |
| android · scroll · uiDroppedFrames  | 86 (80–123)      | 210 (174–225)    | 160 (71–173)     | 134 (121–178)    |
| android · scroll · memoryMb         | 115 (115–115)    | 85.7 (85.5–87)   | 120 (120–122)    | 109 (109–110)    |
| android · fling · uiDroppedFrames   | 10 (7–16)        | 8 (4–23)         | 5 (4–8)          | 6 (5–11)         |
| android · fling · memoryMb          | 101 (101–101)    | 83.3 (82.7–83.3) | 117 (116–124)    | 142 (142–142)    |
| android · slow · uiDroppedFrames    | 31 (29–39)       | 91 (80–96)       | 0 (0–2)          | 0 (0–0)          |
| android · prepend · uiDroppedFrames | 33 (32–39)       | 141 (101–171)    | 1 (0–3)          | 1 (0–4)          |
| android · append · uiDroppedFrames  | 42 (39–47)       | 40 (33–41)       | 21 (20–25)       | 55 (50–58)       |
| android · append · cpuPercent       | 5.3 (5.3–5.4)    | 4.8 (4.6–4.8)    | 13.8 (13.8–13.9) | 13.9 (13.8–13.9) |
| android · cold · coldStartMs        | 684 (627–1286)   | 738 (682–796)    | 1425 (1424–1499) | 1463 (1338–1499) |
| ios · fling · uiDroppedFrames       | 1 (0–1)          | 0 (0–0)          | 109 (103–115)    | 0 (0–0)          |
| ios · fling · cpuPercent            | 19.8 (19.8–19.9) | 19.2 (19.1–19.3) | 43.7 (43.3–43.8) | 29.4 (28.6–29.5) |
| ios · scroll · cpuPercent           | 20.4 (20.3–20.5) | 20.2 (19.1–20.3) | 27 (26.8–27.1)   | 33.3 (32.9–33.5) |
| ios · scroll · firstRowsSinceJsMs   | 68 (39–73)       | 38 (38–39)       | 32 (31–34)       | 27 (21–34)       |
| ios · cold · coldStartMs            | 2482 (2477–2825) | 2542 (2403–4758) | 2484 (2476–4761) | 2535 (2515–2537) |

### Round three → round four, six devices in parallel (medians of 9 runs, min–max)

"flyck R3" is round three (`list-benchmark-v3-{ios,android}.jsonl`, one device, 3 runs). The other
columns are this round's parallel run (`list-benchmark-v4-{ios,android}.jsonl`). The last column
compares flyck's median with the better of the other two lists. Android gfx p90 is capped at 150 ms
by gfxinfo, which is why it reads 150 for every list under this load.

#### android · cold (round four runs: flyck 9, FlashList 9, Legend List 9)

| Metric             | flyck R3 (0.4.0) | flyck R4 (0.6.0) | FlashList v2 R4  | Legend List R4   | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| memoryMb           | 65 (64.3–65.1)   | 65.7 (65.3–73.2) | 63.7 (63.4–78.7) | 62.1 (61.6–63.6) | **loses**           |
| coldStartMs        | 684 (627–1286)   | 1835 (835–2639)  | 3010 (2217–4562) | 2921 (1770–4289) | win/tie             |
| firstRowsSinceJsMs | 33 (30–78)       | 76 (47–149)      | 125 (58–385)     | 108 (68–201)     | win/tie             |

#### android · scroll (round four runs: flyck 9, FlashList 9, Legend List 9)

| Metric             | flyck R3 (0.4.0) | flyck R4 (0.6.0) | FlashList v2 R4  | Legend List R4   | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 59 (58.6–59.1)   | 36 (35–36.6)     | 41.6 (38.8–43.9) | 36.4 (34.1–39.2) | **loses**           |
| uiFpsMin           | 54.1 (45.2–55.1) | 11.8 (8.2–12.8)  | 14.1 (11.8–16.5) | 12.2 (10.8–16.7) | **loses**           |
| uiDroppedFrames    | 86 (80–123)      | 2163 (2036–2303) | 1648 (1446–1802) | 2097 (1786–2361) | **loses**           |
| gfxP90Ms           | 40 (38–42)       | 150 (150–150)    | 150 (150–150)    | 150 (150–150)    | win/tie             |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 849 (403–985)    | 7 (0–12)         | win/tie             |
| cpuPercent         | 53.4 (52.9–53.5) | 50.3 (46.7–57.9) | 45.3 (30.3–47.2) | 53.7 (47.5–56.8) | **loses**           |
| memoryMb           | 115 (115–115)    | 94.8 (90–102)    | 104 (101–113)    | 113 (108–128)    | win/tie             |
| coldStartMs        | 693 (671–698)    | 1385 (731–1805)  | 2706 (1742–3548) | 2342 (1501–3400) | win/tie             |
| firstRowsSinceJsMs | 30 (30–32)       | 84 (37–229)      | 160 (71–471)     | 187 (112–318)    | win/tie             |

#### android · fling (round four runs: flyck 9, FlashList 9, Legend List 9)

| Metric             | flyck R3 (0.4.0) | flyck R4 (0.6.0) | FlashList v2 R4  | Legend List R4   | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 59.8 (59.7–59.9) | 41 (38–42.3)     | 46.3 (44.8–48.1) | 46.2 (43.9–49.1) | **loses**           |
| uiFpsMin           | 57 (56–59)       | 19.7 (11.5–21.6) | 24.6 (15–29.1)   | 24.2 (17–30)     | **loses**           |
| uiDroppedFrames    | 10 (7–16)        | 1201 (1047–1371) | 851 (689–946)    | 797 (629–1009)   | **loses**           |
| gfxP90Ms           | 26 (26–27)       | 150 (150–150)    | 117 (101–150)    | 150 (109–150)    | **loses**           |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 560 (493–657)    | 220 (173–330)    | win/tie             |
| cpuPercent         | 29.5 (29.2–29.8) | 43.7 (36.5–47.8) | 46.2 (44.5–50)   | 40.9 (35.2–50.1) | **loses**           |
| memoryMb           | 101 (101–101)    | 84 (82.8–84.6)   | 116 (106–140)    | 106 (98.8–114)   | win/tie             |
| coldStartMs        | 677 (636–682)    | 1293 (703–2082)  | 2615 (1648–3109) | 2576 (1649–2869) | win/tie             |
| firstRowsSinceJsMs | 29 (29–30)       | 68 (33–105)      | 186 (69–278)     | 111 (55–138)     | win/tie             |

#### android · slow (round four runs: flyck 9, FlashList 9, Legend List 9)

| Metric             | flyck R3 (0.4.0) | flyck R4 (0.6.0) | FlashList v2 R4  | Legend List R4   | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 59.3 (59.1–59.3) | 37.8 (36.4–38.8) | 36.5 (35.5–40.5) | 36.3 (35.1–37.1) | win/tie             |
| uiFpsMin           | 56 (56–57)       | 13.3 (11.8–15.7) | 13.3 (8.8–15.5)  | 13.8 (10.5–15.7) | **loses**           |
| uiDroppedFrames    | 31 (29–39)       | 991 (846–1088)   | 981 (778–1085)   | 1005 (940–1083)  | **loses**           |
| gfxP90Ms           | 34 (34–36)       | 150 (150–150)    | 150 (150–150)    | 150 (150–150)    | win/tie             |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 15 (12–22)       | 0 (0–0)          | win/tie             |
| cpuPercent         | 49 (47.7–49.9)   | 55.3 (42.4–57.4) | 52.4 (39.4–56)   | 52.3 (26.9–57.4) | **loses**           |
| memoryMb           | 75.7 (75.7–75.7) | 74.4 (73.9–75.4) | 71.9 (71.6–72.3) | 71.3 (71–71.9)   | **loses**           |
| coldStartMs        | 667 (637–715)    | 1199 (790–2203)  | 2336 (1408–3254) | 1954 (1487–2977) | win/tie             |
| firstRowsSinceJsMs | 32 (29–38)       | 75 (47–126)      | 146 (95–452)     | 105 (52–215)     | win/tie             |

#### android · prepend (round four runs: flyck 9, FlashList 9, Legend List 9)

| Metric             | flyck R3 (0.4.0) | flyck R4 (0.6.0) | FlashList v2 R4  | Legend List R4   | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 59.5 (59.4–59.5) | 37.5 (36.3–39.5) | 37 (34.5–40.6)   | 37.4 (36.5–43.4) | win/tie             |
| uiFpsMin           | 56 (56–56)       | 13.1 (11.1–13.8) | 12.9 (9.4–15.9)  | 13 (11.6–15.7)   | win/tie             |
| uiDroppedFrames    | 33 (32–39)       | 1445 (1220–1527) | 1483 (1130–1614) | 1456 (1002–1519) | win/tie             |
| gfxP90Ms           | 34 (32–34)       | 150 (150–150)    | 150 (150–150)    | 150 (150–150)    | win/tie             |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 16 (12–22)       | 0 (0–0)          | win/tie             |
| cpuPercent         | 46.4 (45.1–46.4) | 55.3 (42.2–57)   | 55.5 (45.5–58.9) | 56.1 (45.4–57.3) | win/tie             |
| memoryMb           | 68.4 (68.2–68.5) | 72.3 (71.8–73.3) | 78.8 (76.9–79.9) | 74.3 (73.9–76.1) | win/tie             |
| coldStartMs        | 658 (649–677)    | 1329 (1049–2177) | 2848 (1534–3445) | 2883 (1652–3287) | win/tie             |
| firstRowsSinceJsMs | 14 (12–14)       | 30 (18–41)       | 12 (5–21)        | 92 (52–292)      | **loses**           |
| prepends           | 2 (2–2)          | 2 (2–2)          | 0 (0–1)          | 2 (2–2)          |                     |

#### android · append (round four runs: flyck 9, FlashList 9, Legend List 9)

| Metric             | flyck R3 (0.4.0) | flyck R4 (0.6.0) | FlashList v2 R4  | Legend List R4   | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 59.6 (59.6–59.7) | 59.9 (59.7–60)   | 56.9 (54.9–59.1) | 57.5 (55.6–59.2) | win/tie             |
| uiFpsMin           | 58 (58–59)       | 59 (57–59)       | 44.2 (39.3–51.1) | 45.2 (40.3–53.1) | win/tie             |
| uiDroppedFrames    | 42 (39–47)       | 6 (2–34)         | 374 (105–647)    | 327 (98–565)     | win/tie             |
| gfxP90Ms           | 48 (48–48)       | 32 (20–48)       | 69 (40–89)       | 73 (36–93)       | win/tie             |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 1592 (1456–1691) | 0 (0–0)          | win/tie             |
| cpuPercent         | 5.3 (5.3–5.4)    | 2.8 (2.4–5.4)    | 19.4 (16.3–21.4) | 18.7 (14.6–19.8) | win/tie             |
| memoryMb           | 86.6 (86.3–86.7) | 85.2 (84.8–85.7) | 70.4 (68–71.2)   | 76.3 (75.8–76.6) | **loses**           |
| coldStartMs        | 665 (659–724)    | 755 (643–2133)   | 1387 (800–2460)  | 1752 (1258–2751) | win/tie             |
| firstRowsSinceJsMs | 33 (30–53)       | 74 (29–140)      | 112 (62–212)     | 150 (57–284)     | win/tie             |
| pinnedAfterAppend  | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       |                     |

#### ios · cold (round four runs: flyck 9, FlashList 9, Legend List 9)

| Metric             | flyck R3 (0.4.0) | flyck R4 (0.6.0)  | FlashList v2 R4   | Legend List R4   | flyck vs best other |
| ------------------ | ---------------- | ----------------- | ----------------- | ---------------- | ------------------- |
| memoryMb           | 46 (45–46)       | 45 (45–45)        | 38 (38–38)        | 37 (36–37)       | **loses**           |
| coldStartMs        | 2482 (2477–2825) | 6288 (4223–19546) | 6700 (4897–21238) | 6703 (5152–8224) | win/tie             |
| firstRowsSinceJsMs | 39 (38–65)       | 141 (83–188)      | 70 (36–89)        | 57 (27–70)       | **loses**           |

#### ios · scroll (round four runs: flyck 9, FlashList 9, Legend List 9)

| Metric             | flyck R3 (0.4.0) | flyck R4 (0.6.0) | FlashList v2 R4  | Legend List R4   | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiFpsMin           | 59 (59–60)       | 60 (59–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiDroppedFrames    | 1 (0–1)          | 0 (0–1)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| cpuPercent         | 20.4 (20.3–20.5) | 19 (18.6–19.5)   | 43.1 (41.9–44.2) | 36.3 (36–36.7)   | win/tie             |
| memoryMb           | 51 (50–51)       | 50 (50–51)       | 59 (57–59)       | 60 (60–60)       | win/tie             |
| coldStartMs        | 2475 (2443–2483) | 6290 (2641–7032) | 6994 (3859–7380) | 7045 (4701–7262) | win/tie             |
| firstRowsSinceJsMs | 68 (39–73)       | 151 (40–179)     | 72 (59–85)       | 59 (47–69)       | **loses**           |

#### ios · fling (round four runs: flyck 9, FlashList 9, Legend List 9)

| Metric             | flyck R3 (0.4.0) | flyck R4 (0.6.0) | FlashList v2 R4  | Legend List R4   | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 60 (60–60)       | 47 (46.1–48.4)   | 45.6 (45.4–47.2) | 51.5 (50.3–54)   | **loses**           |
| uiFpsMin           | 59 (59–60)       | 33.5 (29–36.6)   | 39.5 (37.5–41)   | 43 (42–46)       | **loses**           |
| uiDroppedFrames    | 1 (0–1)          | 354 (318–371)    | 393 (364–408)    | 246 (172–265)    | **loses**           |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 217 (204–238)    | 148 (139–176)    | win/tie             |
| cpuPercent         | 19.8 (19.8–19.9) | 36.9 (36–37.8)   | 61.1 (60.2–63.2) | 47.3 (46.1–49.1) | win/tie             |
| memoryMb           | 69 (69–70)       | 68 (67–68)       | 58 (56–62)       | 58 (58–59)       | **loses**           |
| coldStartMs        | 2432 (2414–2436) | 6711 (4008–6835) | 6660 (4213–6952) | 6347 (4182–6950) | **loses**           |
| firstRowsSinceJsMs | 39 (39–39)       | 159 (90–180)     | 72 (69–86)       | 58 (32–77)       | **loses**           |

#### ios · slow (round four runs: flyck 9, FlashList 9, Legend List 9)

| Metric             | flyck R3 (0.4.0) | flyck R4 (0.6.0) | FlashList v2 R4  | Legend List R4   | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 59.9 (59.8–59.9) | 59.9 (59.9–59.9) | 60 (60–60)       | 60 (60–60)       | **loses**           |
| uiFpsMin           | 59 (58–59)       | 58 (58–59)       | 60 (60–60)       | 60 (60–60)       | **loses**           |
| uiDroppedFrames    | 2 (2–3)          | 2 (1–2)          | 0 (0–0)          | 0 (0–0)          | **loses**           |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| cpuPercent         | 12.2 (11.3–12.2) | 7.7 (7.2–8.1)    | 11.7 (10.8–12)   | 11.4 (10.8–11.8) | win/tie             |
| memoryMb           | 46 (46–46)       | 46 (46–46)       | 42 (42–42)       | 43 (43–43)       | **loses**           |
| coldStartMs        | 2436 (2419–2447) | 6654 (5559–6764) | 6777 (6658–6893) | 6760 (6657–6969) | win/tie             |
| firstRowsSinceJsMs | 40 (39–40)       | 150 (73–178)     | 74 (45–96)       | 60 (33–67)       | **loses**           |

#### ios · prepend (round four runs: flyck 9, FlashList 9, Legend List 9)

| Metric             | flyck R3 (0.4.0) | flyck R4 (0.6.0) | FlashList v2 R4  | Legend List R4   | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 59.9 (59.8–59.9) | 60 (59.9–60)     | 60 (59.9–60)     | 60 (60–60)       | win/tie             |
| uiFpsMin           | 58 (58–58)       | 59 (58–60)       | 60 (58–60)       | 60 (60–60)       | **loses**           |
| uiDroppedFrames    | 4 (4–5)          | 1 (0–2)          | 0 (0–2)          | 0 (0–0)          | **loses**           |
| nativeBlankFrames  | 1 (1–2)          | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| cpuPercent         | 13.3 (13.2–13.9) | 10.1 (8.6–12.3)  | 20.1 (18.5–21.9) | 15.9 (13.6–18.4) | win/tie             |
| memoryMb           | 42 (42–42)       | 42 (42–42)       | 55 (54–56)       | 49 (48–50)       | win/tie             |
| coldStartMs        | 2414 (2405–2447) | 5129 (2629–6599) | 4370 (2500–6868) | 4369 (2575–6931) | **loses**           |
| firstRowsSinceJsMs | 28 (28–58)       | 127 (58–141)     | 22 (11–36)       | 32 (14–42)       | **loses**           |
| prepends           | 2 (2–2)          | 2 (2–2)          | 0 (0–1)          | 2 (2–2)          |                     |

#### ios · append (round four runs: flyck 9, FlashList 9, Legend List 9)

| Metric             | flyck R3 (0.4.0) | flyck R4 (0.6.0) | FlashList v2 R4  | Legend List R4   | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ---------------- | ---------------- | ------------------- |
| uiFpsAvg           | 60 (59.9–60)     | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiFpsMin           | 59 (58–60)       | 60 (59–60)       | 60 (60–60)       | 60 (60–60)       | win/tie             |
| uiDroppedFrames    | 2 (0–3)          | 0 (0–1)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | 0 (0–0)          | win/tie             |
| cpuPercent         | 5.1 (5–5.3)      | 4 (3.7–4.7)      | 5.8 (5.4–7.3)    | 5.2 (4.8–6)      | win/tie             |
| memoryMb           | 59 (59–59)       | 60 (59–61)       | 46 (46–47)       | 49 (49–50)       | **loses**           |
| coldStartMs        | 2432 (2430–2442) | 2501 (2447–2590) | 3603 (2476–4477) | 3754 (2479–4235) | win/tie             |
| firstRowsSinceJsMs | 37 (37–37)       | 66 (37–83)       | 62 (29–72)       | 32 (21–73)       | **loses**           |
| pinnedAfterAppend  | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       |                     |

### Which list wins where

- **flyck:** no blank area on screen (native probe) in any scenario on either platform. The JS-commit
  probe saw a few rows late in Android prepend (37 frames, median). The lowest CPU on iOS in every scenario
  with motion. The lowest memory after Android scroll and fling and iOS scroll and prepend. Android
  append (6 dropped frames and 2.8% CPU against 327–374 and 19% under load; CPU 4.8% against 14%
  alone). Android cold start and Android time to first rows (about half of either other list).
- **Legend List:** iOS fling under load (246 dropped frames against flyck's 354; alone, both drop 0),
  iOS time to first rows (25–60 ms), Android slow and prepend frames alone (0–1 dropped), and the
  lowest Android cold-scenario memory.
- **FlashList v2:** Android FlashList-style scroll under load (1,648 dropped frames against
  2,097–2,163), the lowest memory in iOS slow and Android append (it ties Legend List in iOS fling), and the best
  Android prepend time to first rows. It shows the most blank area: 849 frames in the Android
  scroll, 1,592 in the Android append and 127–217 in the iOS fling.

### What still loses, and why

- **Android slow and prepend frames** (alone: 91 and 141 dropped against 0–1). The level-2 build
  drops the same (95, 129), so this round did not cause it. The round-three profile still applies:
  flyck redraws every vsync on a scripted scroll, while the React Native apps' JS thread steps it at
  about 30 Hz, and each frame on this emulator waits on its CPU renderer. That this got worse since
  round three (31, 33) is either Nitro UI 0.6.0 or the emulator's state. It was not separated.
- **Android FlashList-style scroll frames** (alone: 210 against 134–160; under load 2,163 against
  1,648–2,097). Row binds are still React renders on the UI thread. Render-ahead moves them out of
  the frame that shows the row, but it cannot make them cheaper. The A/B shows no frame change from
  this round's render-ahead pacing.
- **Memory in cold, slow and append** (iOS cold 45 against 37–38 MB, append 60 against 46–49;
  Android append 85 against 70–76, slow 74 against 71–72). This is the Nitro UI runtime's code and
  heap (round three), not the list. The list's own share went down this round.
- **iOS time to first rows** (alone: 38 ms in scroll and fling against 27–32, cold 68 (37–112) against
  25–29). Round four's profile put the list's own work at about 9 ms of 37. The rest is the screen's
  React commit and the microtask that applies the snapshot.
- **iOS slow: 2 dropped frames against 0**, unchanged since round three. No main-thread stretch of
  8 ms or more was found in a profile.

### Before the upgrade (pre-0.6.0 A/B, Android only)

Before the upgrade, this round's Android changes were A/B-tested on Nitro UI 0.4.0, 2 rounds on one
emulator under heavy host load (`list-benchmark-v4-android-{before,after}.jsonl`). Memory was the
clear result: scroll 115.5 → 85.7 MB, fling 101.9 → 83.7 MB. Dropped frames moved the same way as
here (scroll 193.5 → 114.5, fling 11.5 → 1.5, slow 49.5 → 38), within a spread as large as the
change. Prepend did not change.

## Third round (2026-12-10): profile-driven fixes

**Short version.** Every change below came from a profile. flyck's iOS append went from 71 dropped
frames to 2 (FlashList and Legend List: 0). Android append went from 90 to 42, now the fewest of
the three (45 / 77), and its memory from 105 to 87 MB. Android FlashList-style scroll went from 120
dropped frames to 86, and from 124 to 115 MB. **flyck still loses** on Android scroll, slow and prepend
frames, on memory in most scenarios on both platforms, and on in-app time to first rows on iOS. The
reasons, with profile evidence, are in "Where flyck still loses (third round)". NitroUI was not
moved off the UI thread: the runtime does not allow it without a rewrite (see
`docs/upstream/nitro-ui-list-threading.md`).

### What was profiled, and what it showed

- **Android slow scroll and prepend CPU (46–48% against 9–12%).** simpleperf (`cpu-clock`, app made
  `profileable` only for the profile) put 93.6% of the process's samples in the **RenderThread**
  and 5% in the main thread. 99% of the RenderThread was `GrDirectContext::flushAndSubmit` waiting
  in the emulator's GL pipe (`glBufferDataSyncAEMU` → `QemuPipeStream::commitBufferAndReadFully` →
  `read`). Removing text, corner radii and photos from the rows did not change it, so the rows'
  content is not the cause. gfxinfo framestats showed the difference: over 10 s flyck draws 565
  frames and FlashList 317, because the React Native apps' JS thread steps the scripted scroll at
  about 30 Hz on this emulator, while flyck steps it every vsync. A diagnostic build that stepped
  flyck's scroll every other frame used **8.5% CPU, the same as FlashList's 7.2%**, with "issue draw
  commands" falling from 8.6 to 0.28 ms per frame. So the CPU gap is the emulator's GPU pipe at 60
  frames per second, not flyck's list. It does not apply to hardware GPUs; unverified on a device.
- **iOS append (71 dropped frames).** An Xcode Time Profiler trace (`xctrace`, 20 s), main thread,
  frames slower than 16.7 ms: 42% in `FlyckCollectionView.apply`, of which `index(of:)` rebuilding a
  10,000-entry dictionary for the anchor id (9.6%) and UIKit's batch update; 44% in React's render,
  of which `getIndex` rebuilding a 10,000-entry map (16.7%) and the data source's `insertItem`
  scanning every row for uniqueness (12.2%).
- **Android append** (same code path): `applyRows` rebuilt a `Row` object, compared an item and
  copied two edge arrays for each of the 10,000 rows on every message, and searched every row for
  the anchor.
- **Android scroll (FlashList's pattern).** simpleperf: about 40% of the main thread in row binds
  (`Callback.callSync` from `onBindViewHolder` into Hermes), each a React render inside the frame
  that shows the row. RecyclerView's prefetch (GapWorker) only runs for touch scrolls and flings,
  not for `scrollBy` from code.
- **Memory.** Android `dumpsys meminfo` after append: flyck 89 MB against Legend List 76 MB, of
  which +10 MB "Code" (`.apk mmap`: flyck's APK maps a 21 MB `libNitroUIRuntime.so`, the whole NitroUI
  runtime with Hermes, plus a 6.5 MB cronet library from NitroUI's networking module) and +11 MB
  "Private Other". This is the runtime's footprint, not the list.

### Phase 1: what changed

1. **An appended row is O(1) from data source to native layout** (commit `perf(list): make an
   appended row O(1) …`). `ListDataSource` keeps an id set across inserts and tags the snapshot with
   the insert; NitroUI's `List` sends that row without diffing; `getIndex()` tries the cell's bound
   index first. iOS keeps hints for recently looked-up ids through each change and replaces sizes in
   place. Android applies `applySnapshotChanges` to its rows in place, reuses the edge arrays (they
   keep spare capacity) and keeps the anchor's position. The JavaScript parts are in
   `patches/nitro-ui-renderer@0.4.0.patch` (marked `[flyck patch]`).
2. **Android render-ahead within the frame budget** (`RenderAhead.kt`). After each frame in which the
   list moved, it binds the next rows in the scroll direction (half a viewport plus velocity × average
   bind time, the FlashList / Legend List draw distance) into pooled holders until the frame budget
   runs out, at least one per frame, and hands them to RecyclerView through a `ViewCacheExtension`.
   The bind then runs alongside the RenderThread's draw of the current frame instead of inside the
   next frame's layout. Off during flings: there it only cost memory (an intermediate run: 120 MB
   against 101). A/B on the same emulator state, 2 runs each: slow 31.5 → 20.5 dropped frames,
   scroll 113.5 → about 106, 124.6 → 113.5 MB.

Tried and not kept: render-ahead during flings (more memory, no frame gain); binding ahead only
within the remaining budget (the main thread almost never had budget left after a frame on the
emulator, so it bound 5 rows in 20 s).

### Phase 2: off the UI thread (not done; proposal written)

NitroUI 0.4.0's `JSRuntime` is "a Hermes runtime confined to Android's main Looper": every entry
point checks the main thread, `NitroUIDispatcher` dispatches every runtime task to the main thread
on iOS, and views are JSI host objects whose setters mutate the platform view synchronously. Moving
React's reconciliation to another thread needs a mutation log applied in a main-thread mount phase,
which changes every view setter on both platforms and the runtime's ownership model. That is a
renderer rewrite, not a patch, so no NitroUI threading patch was made. The design, staged so each
step ships on its own, is `docs/upstream/nitro-ui-list-threading.md` (draft, not opened).

### Before → after (medians of 3 runs, min–max)

"Before" is the second round (`list-benchmark-{ios,android}.jsonl`), "after" this round
(`list-benchmark-v3-{ios,android}.jsonl`), same method and apps. The last column compares flyck's
median with the better of the other two lists ("win/tie" or **loses**). Videos of fling and append
for all three lists on both platforms: `/tmp/flyck-bench/list-bench-v3/*.mp4` (local only).

**After the device-test fix.** chat-bench's Android device suite then caught two regressions in this
round's Android code (a row moving 40 pt when a message arrived under a finger, from reusing the edge
arrays in place; and slower anchor jumps, from render-ahead binding past each jump). The fix copies
the edge arrays again and runs render-ahead only for scrolls from code, never under a finger or
after a jump. None of the benchmark's scenarios drags, jumps by anchor or depends on the array copy,
so the tables below (measured before the fix) stand for the shipped code. A full Android re-run
after the fix (`list-benchmark-v3-android-postfix.jsonl`) is **not usable**: another session booted
a second emulator during it, and all three lists degraded together (FlashList-style scroll 381–604
dropped frames for every list, against 62–86 in the clean run). Its append, the scenario the fix
touches most, agreed with the clean run: flyck 32 dropped frames against 37 / 70, 86 MB.

**Emulator drift.** Android slow and prepend show more dropped frames for flyck than in the second
round (31 against 13, 33 against 23). The build from before this round (2c49c8f3), run again on
today's emulator, dropped **29 (13–36) and 42 (27–44)**, so the change is the emulator's state, not
this round's code. Compare within a round.

#### android · cold

| Metric             | flyck before     | flyck after    | FlashList v2 after | Legend List after | flyck vs best other |
| ------------------ | ---------------- | -------------- | ------------------ | ----------------- | ------------------- |
| memoryMb           | 64.9 (64.9–65.6) | 65 (64.3–65.1) | 62.7 (62.7–62.8)   | 61 (60.8–61.2)    | **loses**           |
| coldStartMs        | 701 (644–789)    | 684 (627–1286) | 1426 (1338–1442)   | 1416 (1402–1417)  | win/tie             |
| firstRowsSinceJsMs | 32 (31–33)       | 33 (30–78)     | 89 (60–116)        | 99 (87–151)       | win/tie             |

#### android · scroll

| Metric             | flyck before        | flyck after         | FlashList v2 after | Legend List after | flyck vs best other |
| ------------------ | ------------------- | ------------------- | ------------------ | ----------------- | ------------------- |
| uiFpsAvg           | 58.6 (58.6–59.1)    | 59 (58.6–59.1)      | 59.1 (59.1–59.6)   | 59.3 (59.3–59.4)  | **loses**           |
| uiFpsMin           | 50.1 (49.4–52.1)    | 54.1 (45.2–55.1)    | 51.1 (50.1–52.1)   | 53.1 (53.1–54.1)  | win/tie             |
| uiDroppedFrames    | 120 (78–122)        | 86 (80–123)         | 73 (35–81)         | 62 (54–63)        | **loses**           |
| gfxP90Ms           | 42 (40–42)          | 40 (38–42)          | 36 (32–38)         | 36 (34–36)        | **loses**           |
| nativeBlankFrames  | 0 (0–0)             | 0 (0–0)             | 128 (111–190)      | 0 (0–2)           | win/tie             |
| cpuPercent         | 52 (51.5–54)        | 53.4 (52.9–53.5)    | 46.3 (46.2–46.4)   | 50.7 (50.4–50.8)  | **loses**           |
| memoryMb           | 124.2 (123.6–124.3) | 115.3 (114.8–115.4) | 118 (116.9–120.3)  | 101.3 (100.2–102) | **loses**           |
| coldStartMs        | 678 (622–684)       | 693 (671–698)       | 1420 (1381–1477)   | 1361 (1274–1388)  | win/tie             |
| firstRowsSinceJsMs | 31 (29–35)          | 30 (30–32)          | 71 (57–109)        | 141 (62–148)      | win/tie             |

#### android · fling

| Metric             | flyck before     | flyck after         | FlashList v2 after  | Legend List after   | flyck vs best other |
| ------------------ | ---------------- | ------------------- | ------------------- | ------------------- | ------------------- |
| uiFpsAvg           | 59.8 (59.6–59.9) | 59.8 (59.7–59.9)    | 59.9 (59.9–59.9)    | 59.9 (59.8–59.9)    | **loses**           |
| uiFpsMin           | 58 (57–59)       | 57 (56–59)          | 59 (59–59)          | 59 (59–59)          | **loses**           |
| uiDroppedFrames    | 12 (5–23)        | 10 (7–16)           | 7 (5–7)             | 7 (6–14)            | **loses**           |
| gfxP90Ms           | 27 (26–27)       | 26 (26–27)          | 34 (32–34)          | 34 (34–34)          | win/tie             |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)             | 560 (522–586)       | 488 (483–493)       | win/tie             |
| cpuPercent         | 29.1 (28.9–29.2) | 29.5 (29.2–29.8)    | 37.7 (37.2–38.7)    | 27.1 (27–28.5)      | **loses**           |
| memoryMb           | 101 (100.9–101)  | 100.6 (100.6–100.8) | 119.9 (115.7–120.4) | 113.7 (112.3–128.4) | win/tie             |
| coldStartMs        | 684 (650–697)    | 677 (636–682)       | 1356 (1330–1424)    | 1418 (1327–1436)    | win/tie             |
| firstRowsSinceJsMs | 30 (30–39)       | 29 (29–30)          | 93 (58–224)         | 90 (67–213)         | win/tie             |

#### android · slow

| Metric             | flyck before     | flyck after      | FlashList v2 after | Legend List after | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ------------------ | ----------------- | ------------------- |
| uiFpsAvg           | 59.7 (59.6–59.7) | 59.3 (59.1–59.3) | 60 (60–60)         | 60 (60–60)        | **loses**           |
| uiFpsMin           | 58 (56–58)       | 56 (56–57)       | 60 (60–60)         | 60 (60–60)        | **loses**           |
| uiDroppedFrames    | 13 (10–13)       | 31 (29–39)       | 0 (0–0)            | 0 (0–0)           | **loses**           |
| gfxP90Ms           | 32 (32–32)       | 34 (34–36)       | 18 (18–19)         | 18 (18–19)        | **loses**           |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 97 (52–97)         | 0 (0–0)           | win/tie             |
| cpuPercent         | 47.8 (46.1–48.5) | 49 (47.7–49.9)   | 8.9 (7.3–9.1)      | 7.8 (7.7–9.2)     | **loses**           |
| memoryMb           | 76.1 (76.1–76.3) | 75.7 (75.7–75.7) | 67.3 (67.2–67.5)   | 66.8 (66.6–66.8)  | **loses**           |
| coldStartMs        | 665 (651–681)    | 667 (637–715)    | 1375 (1355–1409)   | 1424 (1391–1482)  | win/tie             |
| firstRowsSinceJsMs | 32 (31–32)       | 32 (29–38)       | 55 (49–66)         | 74 (67–80)        | win/tie             |

#### android · prepend

| Metric             | flyck before     | flyck after      | FlashList v2 after | Legend List after | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ------------------ | ----------------- | ------------------- |
| uiFpsAvg           | 59.6 (59.3–59.8) | 59.5 (59.4–59.5) | 60 (60–60)         | 60 (60–60)        | **loses**           |
| uiFpsMin           | 56 (54.1–56)     | 56 (56–56)       | 60 (60–60)         | 60 (60–60)        | **loses**           |
| uiDroppedFrames    | 23 (11–40)       | 33 (32–39)       | 0 (0–0)            | 0 (0–0)           | **loses**           |
| gfxP90Ms           | 32 (31–34)       | 34 (32–34)       | 19 (19–19)         | 19 (17–19)        | **loses**           |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 25 (23–25)         | 0 (0–0)           | win/tie             |
| cpuPercent         | 45.1 (43.7–45.7) | 46.4 (45.1–46.4) | 11.1 (11–12.1)     | 11.6 (10.6–12.8)  | **loses**           |
| memoryMb           | 70.8 (70.8–70.9) | 68.4 (68.2–68.5) | 72.4 (72.4–72.9)   | 71.1 (70.8–71.5)  | win/tie             |
| coldStartMs        | 672 (665–686)    | 658 (649–677)    | 1325 (1310–1358)   | 1365 (1307–1397)  | win/tie             |
| firstRowsSinceJsMs | 17 (14–21)       | 14 (12–14)       | 31 (5–147)         | 59 (48–76)        | win/tie             |
| prepends           | 2 (2–2)          | 2 (2–2)          | 0 (0–0)            | 0 (0–0)           |                     |

#### android · append

| Metric             | flyck before     | flyck after      | FlashList v2 after | Legend List after | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ------------------ | ----------------- | ------------------- |
| uiFpsAvg           | 59.2 (59.2–59.3) | 59.6 (59.6–59.7) | 59.6 (59.4–59.6)   | 59.4 (59.3–59.5)  | win/tie             |
| uiFpsMin           | 57 (56–57)       | 58 (58–59)       | 59 (55.2–59)       | 59 (52.1–59)      | **loses**           |
| uiDroppedFrames    | 90 (87–92)       | 42 (39–47)       | 45 (43–68)         | 77 (65–85)        | win/tie             |
| gfxP90Ms           | 20 (20–21)       | 48 (48–48)       | 32 (32–38)         | 32 (32–34)        | **loses**           |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 1713 (1695–1714)   | 0 (0–0)           | win/tie             |
| cpuPercent         | 7.1 (7.1–7.2)    | 5.3 (5.3–5.4)    | 13.6 (7.1–14)      | 13.6 (7–14.1)     | win/tie             |
| memoryMb           | 105 (101–109.1)  | 86.6 (86.3–86.7) | 68.2 (67–68.5)     | 73.9 (73.5–74.5)  | **loses**           |
| pinnedAfterAppend  | 60 (60–60)       | 60 (60–60)       | 60 (60–60)         | 60 (60–60)        |                     |
| coldStartMs        | 692 (668–925)    | 665 (659–724)    | 1376 (1364–1630)   | 1443 (1429–2074)  | win/tie             |
| firstRowsSinceJsMs | 33 (32–47)       | 33 (30–53)       | 63 (54–123)        | 96 (74–107)       | win/tie             |

#### ios · cold

| Metric             | flyck before     | flyck after      | FlashList v2 after | Legend List after | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ------------------ | ----------------- | ------------------- |
| memoryMb           | 49 (49–49)       | 46 (45–46)       | 41 (41–41)         | 41 (41–41)        | **loses**           |
| coldStartMs        | 2424 (2423–2437) | 2482 (2477–2825) | 2505 (2477–2534)   | 2623 (2604–2645)  | win/tie             |
| firstRowsSinceJsMs | 37 (37–37)       | 39 (38–65)       | 32 (27–41)         | 23 (22–26)        | **loses**           |

#### ios · scroll

| Metric             | flyck before     | flyck after      | FlashList v2 after | Legend List after | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ------------------ | ----------------- | ------------------- |
| uiFpsAvg           | 60 (60–60)       | 60 (60–60)       | 60 (60–60)         | 60 (60–60)        | win/tie             |
| uiFpsMin           | 60 (60–60)       | 59 (59–60)       | 60 (60–60)         | 60 (60–60)        | **loses**           |
| uiDroppedFrames    | 0 (0–0)          | 1 (0–1)          | 0 (0–0)            | 0 (0–0)           | **loses**           |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 0 (0–0)            | 0 (0–0)           | win/tie             |
| cpuPercent         | 21.2 (21.1–21.3) | 20.4 (20.3–20.5) | 28.2 (27.7–28.4)   | 34.9 (34.7–35.2)  | win/tie             |
| memoryMb           | 53 (53–55)       | 51 (50–51)       | 64 (63–65)         | 67 (66–67)        | win/tie             |
| coldStartMs        | 2407 (2405–2448) | 2475 (2443–2483) | 2480 (2479–2492)   | 2470 (2464–2654)  | **loses**           |
| firstRowsSinceJsMs | 38 (38–40)       | 68 (39–73)       | 28 (27–31)         | 22 (22–23)        | **loses**           |

#### ios · fling

| Metric             | flyck before     | flyck after      | FlashList v2 after | Legend List after | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ------------------ | ----------------- | ------------------- |
| uiFpsAvg           | 60 (60–60)       | 60 (60–60)       | 58 (57.8–58.1)     | 60 (60–60)        | win/tie             |
| uiFpsMin           | 60 (59–60)       | 59 (59–60)       | 55 (53–55)         | 60 (60–60)        | **loses**           |
| uiDroppedFrames    | 0 (0–1)          | 1 (0–1)          | 59 (54–62)         | 0 (0–0)           | **loses**           |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 131 (125–134)      | 0 (0–1)           | win/tie             |
| cpuPercent         | 19.6 (19.4–19.6) | 19.8 (19.8–19.9) | 44.5 (44.2–44.7)   | 29.5 (29.4–29.6)  | win/tie             |
| memoryMb           | 70 (69–70)       | 69 (69–70)       | 65 (65–66)         | 64 (63–64)        | **loses**           |
| coldStartMs        | 2430 (2406–2435) | 2432 (2414–2436) | 2486 (2471–2497)   | 2478 (2446–2484)  | win/tie             |
| firstRowsSinceJsMs | 39 (38–39)       | 39 (39–39)       | 30 (29–31)         | 32 (23–33)        | **loses**           |

#### ios · slow

| Metric             | flyck before     | flyck after      | FlashList v2 after | Legend List after | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ------------------ | ----------------- | ------------------- |
| uiFpsAvg           | 59.8 (59.8–59.9) | 59.9 (59.8–59.9) | 60 (60–60)         | 60 (60–60)        | **loses**           |
| uiFpsMin           | 58 (58–59)       | 59 (58–59)       | 60 (60–60)         | 60 (60–60)        | **loses**           |
| uiDroppedFrames    | 3 (2–3)          | 2 (2–3)          | 0 (0–0)            | 0 (0–0)           | **loses**           |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 0 (0–0)            | 0 (0–0)           | win/tie             |
| cpuPercent         | 11.9 (11.5–11.9) | 12.2 (11.3–12.2) | 19.6 (18.5–19.9)   | 20.3 (19.3–20.5)  | win/tie             |
| memoryMb           | 49 (49–49)       | 46 (46–46)       | 48 (48–48)         | 48 (48–48)        | win/tie             |
| coldStartMs        | 2427 (2411–2427) | 2436 (2419–2447) | 2481 (2468–2491)   | 2461 (2459–2530)  | win/tie             |
| firstRowsSinceJsMs | 39 (38–40)       | 40 (39–40)       | 28 (27–30)         | 24 (22–25)        | **loses**           |

#### ios · prepend

| Metric             | flyck before     | flyck after      | FlashList v2 after | Legend List after | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ------------------ | ----------------- | ------------------- |
| uiFpsAvg           | 59.9 (59.8–59.9) | 59.9 (59.8–59.9) | 60 (60–60)         | 60 (60–60)        | **loses**           |
| uiFpsMin           | 58 (58–58)       | 58 (58–58)       | 60 (60–60)         | 60 (60–60)        | **loses**           |
| uiDroppedFrames    | 4 (4–5)          | 4 (4–5)          | 0 (0–0)            | 0 (0–0)           | **loses**           |
| nativeBlankFrames  | 1 (0–2)          | 1 (1–2)          | 0 (0–0)            | 0 (0–0)           | **loses**           |
| cpuPercent         | 13 (12.6–13.4)   | 13.3 (13.2–13.9) | 23.4 (23.2–24.2)   | 22.3 (22–22.5)    | win/tie             |
| memoryMb           | 42 (42–42)       | 42 (42–42)       | 61 (60–61)         | 55 (55–55)        | win/tie             |
| coldStartMs        | 2417 (2393–2433) | 2414 (2405–2447) | 2467 (2467–2474)   | 2472 (2451–2473)  | win/tie             |
| firstRowsSinceJsMs | 28 (28–29)       | 28 (28–58)       | 8 (6–9)            | 14 (12–14)        | **loses**           |
| prepends           | 2 (2–2)          | 2 (2–2)          | 1 (0–1)            | 2 (2–2)           |                     |

#### ios · append

| Metric             | flyck before     | flyck after      | FlashList v2 after | Legend List after | flyck vs best other |
| ------------------ | ---------------- | ---------------- | ------------------ | ----------------- | ------------------- |
| uiFpsAvg           | 58.8 (58.7–58.8) | 60 (59.9–60)     | 60 (60–60)         | 60 (60–60)        | win/tie             |
| uiFpsMin           | 58 (58–58)       | 59 (58–60)       | 60 (60–60)         | 60 (60–60)        | **loses**           |
| uiDroppedFrames    | 71 (68–76)       | 2 (0–3)          | 0 (0–0)            | 0 (0–0)           | **loses**           |
| nativeBlankFrames  | 0 (0–0)          | 0 (0–0)          | 0 (0–0)            | 0 (0–0)           | win/tie             |
| cpuPercent         | 6.3 (6.2–6.4)    | 5.1 (5–5.3)      | 8 (7.4–8.1)        | 6.2 (6.1–6.4)     | win/tie             |
| memoryMb           | 65 (65–66)       | 59 (59–59)       | 50 (50–50)         | 52 (52–55)        | **loses**           |
| pinnedAfterAppend  | 60 (60–60)       | 60 (60–60)       | 60 (60–60)         | 60 (60–60)        |                     |
| coldStartMs        | 2429 (2387–2435) | 2432 (2430–2442) | 2484 (2458–2493)   | 2475 (2449–2525)  | win/tie             |
| firstRowsSinceJsMs | 38 (37–39)       | 37 (37–37)       | 29 (28–29)         | 22 (20–24)        | **loses**           |

### Where flyck still loses (third round)

- **Android scroll, slow and prepend frames** (scroll 86 dropped frames against 73 / 62, slow 31
  against 0, prepend 33 against 0; gfx p90 34–40 ms against 18–36). The RenderThread waits on the
  emulator's GL pipe on every frame flyck draws, and flyck draws every vsync while the React Native
  apps' scripted scroll steps at about 30 Hz (profile above). On scroll, row binds still run on the
  UI thread (render-ahead moved part of them). CPU on slow/prepend (49% / 46% against 8–12%) has
  the same cause.
- **Android append gfx p90 (48 ms against 32).** gfxinfo's p90 over a run of mostly idle frames;
  dropped UI frames, the probe's measure, went to 42, the fewest of the three. Not profiled further.
- **Memory, both platforms, most scenarios** (iOS cold 46 against 41 MB, append 59 against 50;
  Android append 87 against 68, slow 76 against 67). The NitroUI runtime's code (a 21 MB native
  library mapped from the APK) and its JavaScript heap; the list's own share went down (append
  −18 MB on Android, −6 MB on iOS).
- **iOS slow and prepend: 2–4 dropped frames against 0**, and in-app **time to first rows** (37–40 ms
  against 22–32 ms; whole cold start is equal or better). Row renders on the main thread.
- **iOS append: 2 dropped frames against 0**, and **Android fling floor 57 against 59**, within the
  spread of the runs.

---

_Everything below is the second round, kept for the method and the full metric tables._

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
# Several devices at once (fourth round): one driver per device, each on its own port
AGENT_DEVICE=<…> bun scripts/run-list-bench.ts --platform ios --device <udid-2> --runs 3 --port 8102
bun scripts/run-list-bench.ts --platform ios --summarize --by-device
# Fifth round: wait for a quiet host before each launch (every row records hostLoad)
AGENT_DEVICE=<…> bun scripts/run-list-bench.ts --platform android --device emulator-5554 --runs 3 --max-load 12
# Sixth round: iOS rows also record firstRowsShownSinceJsMs / firstRowsShownMs (rebuild all three apps for the probe)
AGENT_DEVICE=<…> bun scripts/run-list-bench.ts --platform ios --device <udid> --runs 3 --max-load 12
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
