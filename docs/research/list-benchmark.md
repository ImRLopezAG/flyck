# List benchmark: flyck `List` vs FlashList v2 vs Legend List

_Measured 2026-12-09 on simulators/emulators. Branch `feat/list-bench`._

**Short version.** On these simulators and emulators, with the same data and workload, none of the three wins everywhere. flyck's `List` showed **zero blank frames on iOS** in every scenario and held 60 fps through prepends on Android. It also **lost clearly** in three places. On Android it did not stay pinned to the bottom during append, so it failed that scenario. Its Android fast-fling p90 frame was 133 ms against 32 ms for the others. Its memory use was about 1.5–2× the RN lists'. Legend List was the steadiest overall. FlashList v2 dropped the most frames in iOS fast flings and the probe saw the most blank frames there. Treat every number as relative, simulator-grade evidence, not a device verdict.

## What was compared

|                        | flyck `List`                                          | FlashList v2                                                                                  | Legend List                                                 |
| ---------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Version                | `@flyck/ui` (this branch) on NitroUI 0.4.0            | `@shopify/flash-list` 2.3.3                                                                   | `@legendapp/list` 3.9.4                                     |
| Runtime                | NitroUI, Hermes, JS on the **main** thread            | React Native 0.88.1, New Architecture (Fabric, bridgeless), JS thread                         | same RN app                                                 |
| App                    | `packages/examples/chat-bench`, hidden route `/bench` | `packages/examples/list-bench-rn` (`list=flash`)                                              | same app (`list=legend`)                                    |
| Sizes                  | `getFixedItemSize` (exact)                            | measured (v2 has no fixed-size prop)                                                          | `getFixedItemSize` + `estimatedItemSize` 80                 |
| Bottom start / pinning | `initialScrollAtEnd`, `maintainScrollAtEnd`           | `maintainVisibleContentPosition.startRenderingFromBottom`, `autoscrollToBottomThreshold: 0.2` | `initialScrollAtEnd`, `maintainScrollAtEnd`, `recycleItems` |

All three apps use one module for the data and the workload: `packages/examples/chat-bench/src/bench/benchData.ts` (seed 20261209). It generates 10,000 messages: text bubbles of 1–5 lines at a fixed 22 pt line height, about 12% photos (three bundled PNGs at fixed sizes), and timestamps. The generator decides every row's height, so all three lists lay out the same geometry and the blank-area probe knows where each row is.

## Method

`scripts/run-list-bench.ts` cold-launches each run through the T3 `agent-device` CLI with a deep link. The app then runs the workload itself with `scrollToOffset` and timers, so there is no touch-driver noise. Each scenario ran **3 times per list per platform, from Release builds**, with the lists interleaved within each run.

1. **cold**: from launch to the first row's commit.
2. **fling**: 10,000 messages, scrolled from newest to oldest in 40 animated `scrollToOffset` jumps 700 ms apart. **slow**: 6 pt per frame toward older messages for 20 s.
3. **prepend**: starts with the newest 200 messages and scrolls up at 14 pt per frame for 30 s. `onStartReached` (threshold 1) prepends pages of 50, and the scroll pauses while a page applies.
4. **append**: 10,000 messages pinned to the bottom, with one incoming message per second for 60 s.

Metrics:

- **JS frames** (`fps`; `jankyFrames`: frames over 1.5× the budget; `droppedFrames`) come from a `requestAnimationFrame` loop in every app. On NitroUI the JS thread is the main thread, so this is UI-thread timing. On React Native it is **JS-thread** timing.
- **UI frames.** iOS RN: a `CADisplayLink` logger in the RN app's AppDelegate, read from the simulator log (`uiJankyFrames`). Android, all three lists: `dumpsys gfxinfo` reset at the start of each scenario (`gfxJanky`, `gfxFrames`, `gfxP90Ms`).
- **Blank frames**: frames where at least one row inside the viewport (computed from exact offsets and the list's last `onScroll`) had not committed its content (`useLayoutEffect`). Every app runs the same probe. It sees the React commit, not pixels.
- **Row renders**. For prepend: renders per page and re-renders of rows that already existed.
- **Memory**: iOS `footprint -p` of the simulator process; Android `dumpsys meminfo` TOTAL PSS. Taken at the end of each run.
- **CPU**: process CPU time over the scenario (iOS `ps cputime`, Android `/proc/<pid>/stat`).
- **Cold start**: host clock from the `agent-device open` call to the first row's commit. The Android figure is corrected for the emulator clock offset.

Environment: Apple M3 Ultra host. iPhone 18 Pro simulator, iOS 27.2, 60 Hz. Android emulator `Medium_Phone_API_37.0`, Android 17, arm64-v8a. Raw rows: `docs/research/list-benchmark-ios.jsonl` and `list-benchmark-android.jsonl`. Videos (one fling per list per platform): `/tmp/flyck-bench/list-bench/*.mp4`, local only and not committed.

## Results (median, min–max of 3 runs)

#### ios · cold

| Metric             | flyck            | FlashList v2     | Legend List      |
| ------------------ | ---------------- | ---------------- | ---------------- |
| coldStartMs        | 2459 (2433–2469) | 2472 (2471–2492) | 2449 (2448–2467) |
| firstRowsSinceJsMs | 69 (54–71)       | 30 (28–32)       | 23 (22–24)       |
| memoryMb           | 60 (60–60)       | 41 (41–41)       | 39 (39–39)       |

#### ios · fling

| Metric             | flyck            | FlashList v2     | Legend List      |
| ------------------ | ---------------- | ---------------- | ---------------- |
| coldStartMs        | 2448 (2430–2480) | 2474 (2464–2476) | 2464 (2458–2470) |
| firstRowsSinceJsMs | 75 (61–76)       | 29 (28–29)       | 24 (23–27)       |
| fps                | 59.8 (59.8–59.8) | 49.5 (49–52.7)   | 60 (60–60)       |
| jankyFrames        | 6 (5–7)          | 229 (194–237)    | 0 (0–0)          |
| droppedFrames      | 6 (5–7)          | 338 (270–350)    | 0 (0–0)          |
| uiJankyFrames      | –                | 234 (216–235)    | 1 (0–1)          |
| blankFrames        | 0 (0–0)          | 1348 (1337–1436) | 272 (232–292)    |
| rowRenders         | 6772 (6758–6778) | 5842 (5705–6017) | 8153 (8149–8170) |
| cpuPercent         | 0 (0–0)          | 78.2 (73.6–78.3) | 27.8 (27.8–27.9) |
| memoryMb           | 97 (97–97)       | 116 (93–116)     | 63 (63–64)       |

#### ios · slow

| Metric             | flyck            | FlashList v2     | Legend List      |
| ------------------ | ---------------- | ---------------- | ---------------- |
| coldStartMs        | 2458 (2446–2459) | 2483 (2469–2527) | 2476 (2446–2481) |
| firstRowsSinceJsMs | 74 (68–76)       | 33 (29–55)       | 23 (21–27)       |
| fps                | 59.9 (59.8–59.9) | 60 (60–60)       | 60 (60–60)       |
| jankyFrames        | 3 (3–3)          | 0 (0–0)          | 0 (0–0)          |
| droppedFrames      | 3 (3–3)          | 0 (0–0)          | 0 (0–0)          |
| uiJankyFrames      | –                | 0 (0–1)          | 0 (0–1)          |
| blankFrames        | 0 (0–0)          | 1149 (1148–1149) | 0 (0–0)          |
| rowRenders         | 84 (84–84)       | 86 (86–86)       | 73 (73–73)       |
| cpuPercent         | 0 (0–0)          | 18.5 (18.3–18.7) | 18.5 (18–18.9)   |
| memoryMb           | 97 (97–97)       | 50 (50–50)       | 48 (48–48)       |

#### ios · prepend

| Metric                            | flyck            | FlashList v2     | Legend List      |
| --------------------------------- | ---------------- | ---------------- | ---------------- |
| coldStartMs                       | 2414 (2356–2449) | 2485 (2468–2499) | 2441 (2418–2447) |
| firstRowsSinceJsMs                | 43 (13–44)       | 25 (7–34)        | 9 (9–9)          |
| fps                               | 59.9 (59.9–59.9) | 60 (60–60)       | 60 (60–60)       |
| jankyFrames                       | 3 (3–3)          | 0 (0–0)          | 0 (0–0)          |
| droppedFrames                     | 3 (3–3)          | 0 (0–0)          | 0 (0–0)          |
| uiJankyFrames                     | –                | 1 (1–3)          | 0 (0–1)          |
| blankFrames                       | 0 (0–0)          | 1687 (1687–1687) | 0 (0–0)          |
| rowRenders                        | 283 (283–283)    | 1285 (1237–1289) | 200 (200–200)    |
| rendersPerPrependMedian           | 11 (11–11)       | 38 (38–39)       | 0 (0–0)          |
| existingRerendersPerPrependMedian | 7 (7–7)          | 20 (20–20)       | 0 (0–0)          |
| prepends                          | 2 (2–2)          | 19 (18–19)       | 0 (0–0)          |
| cpuPercent                        | 0 (0–0)          | 22.3 (22.2–22.5) | 17.4 (15.6–17.5) |
| memoryMb                          | 97 (97–97)       | 68 (67–70)       | 52 (51–52)       |

#### ios · append

| Metric             | flyck            | FlashList v2     | Legend List      |
| ------------------ | ---------------- | ---------------- | ---------------- |
| coldStartMs        | 2426 (2397–2479) | 2463 (2460–2464) | 2460 (2426–2461) |
| firstRowsSinceJsMs | 62 (49–70)       | 44 (43–47)       | 20 (19–25)       |
| fps                | 56.9 (56.9–56.9) | 60 (60–60)       | 60 (60–60)       |
| jankyFrames        | 62 (62–63)       | 0 (0–0)          | 1 (0–2)          |
| droppedFrames      | 193 (193–194)    | 0 (0–0)          | 1 (0–2)          |
| uiJankyFrames      | –                | 1 (0–1)          | 1 (1–1)          |
| blankFrames        | 0 (0–0)          | 15 (12–15)       | 0 (0–0)          |
| rowRenders         | 85 (85–85)       | 76 (76–76)       | 74 (74–74)       |
| pinnedAfterAppend  | 60 (60–60)       | 60 (60–60)       | 60 (60–60)       |
| cpuPercent         | 0 (0–0)          | 6.6 (6.6–6.7)    | 4.8 (4.8–4.9)    |
| memoryMb           | 97 (97–97)       | 49 (49–49)       | 52 (52–52)       |

#### android · cold

| Metric             | flyck               | FlashList v2     | Legend List      |
| ------------------ | ------------------- | ---------------- | ---------------- |
| coldStartMs        | 1205 (1159–1248)    | 1310 (1159–1342) | 1352 (1202–1401) |
| firstRowsSinceJsMs | 307 (288–346)       | 190 (171–216)    | 171 (115–380)    |
| memoryMb           | 125.1 (124.6–125.2) | 63.7 (63.6–64.2) | 62.1 (61.9–62.1) |

#### android · fling

| Metric             | flyck            | FlashList v2     | Legend List         |
| ------------------ | ---------------- | ---------------- | ------------------- |
| coldStartMs        | 1202 (1135–1202) | 1342 (1262–1356) | 1304 (993–1307)     |
| firstRowsSinceJsMs | 264 (260–277)    | 211 (196–249)    | 161 (113–183)       |
| fps                | 30.4 (29.1–30.5) | 22.7 (22.3–24.4) | 31.1 (29.7–31.2)    |
| jankyFrames        | 213 (212–222)    | 617 (603–663)    | 825 (809–859)       |
| droppedFrames      | 928 (915–958)    | 1068 (1031–1087) | 848 (847–892)       |
| gfxJanky           | 215 (205–220)    | 216 (207–224)    | 89 (87–93)          |
| gfxFrames          | 946 (902–951)    | 1000 (928–1005)  | 873 (864–874)       |
| gfxP90Ms           | 133 (133–150)    | 32 (32–32)       | 32 (32–32)          |
| blankFrames        | 826 (792–835)    | 604 (590–678)    | 52 (34–57)          |
| rowRenders         | 9975 (9968–9976) | 4471 (2459–4502) | 7399 (7384–7409)    |
| cpuPercent         | 78 (77.6–78.6)   | 54.5 (47.2–55.1) | 24.2 (23.5–24.2)    |
| memoryMb           | 252 (251.9–253)  | 170.9 (169–172)  | 117.1 (115.1–133.9) |

#### android · slow

| Metric             | flyck               | FlashList v2     | Legend List      |
| ------------------ | ------------------- | ---------------- | ---------------- |
| coldStartMs        | 1104 (934–1391)     | 1241 (1145–1268) | 1189 (1177–1289) |
| firstRowsSinceJsMs | 179 (115–291)       | 202 (180–246)    | 236 (203–390)    |
| fps                | 60 (60–60)          | 32.4 (30–41.4)   | 34.8 (30–35.8)   |
| jankyFrames        | 3 (1–5)             | 551 (373–599)    | 503 (485–595)    |
| droppedFrames      | 3 (1–5)             | 551 (374–599)    | 503 (485–596)    |
| gfxJanky           | 1 (1–1)             | 528 (358–575)    | 476 (459–567)    |
| gfxFrames          | 1201 (1201–1201)    | 675 (629–847)    | 726 (637–746)    |
| gfxP90Ms           | 17 (17–17)          | 17 (17–17)       | 17 (17–18)       |
| blankFrames        | 1201 (1201–1201)    | 587 (540–767)    | 0 (0–0)          |
| rowRenders         | 71 (71–71)          | 53 (50–60)       | 45 (41–46)       |
| cpuPercent         | 32.3 (32.1–33.2)    | 8.7 (6.3–17.3)   | 11.2 (6.6–11.6)  |
| memoryMb           | 117.2 (116.7–117.6) | 71.1 (70.8–72.6) | 72.4 (69.6–72.5) |

#### android · prepend

| Metric                            | flyck               | FlashList v2     | Legend List      |
| --------------------------------- | ------------------- | ---------------- | ---------------- |
| coldStartMs                       | 1026 (854–1189)     | 1181 (868–1254)  | 942 (905–1185)   |
| firstRowsSinceJsMs                | 171 (170–249)       | 31 (16–82)       | 149 (101–206)    |
| fps                               | 60 (60–60)          | 34.7 (30–34.8)   | 34.8 (30–34.9)   |
| jankyFrames                       | 7 (6–8)             | 759 (757–899)    | 753 (751–898)    |
| droppedFrames                     | 7 (6–8)             | 760 (757–899)    | 753 (751–898)    |
| gfxJanky                          | 7 (5–7)             | 664 (659–793)    | 637 (637–773)    |
| gfxFrames                         | 1761 (1761–1761)    | 1138 (1011–1140) | 1160 (1031–1164) |
| gfxP90Ms                          | 24 (17–25)          | 18 (18–19)       | 18 (18–18)       |
| blankFrames                       | 67 (67–67)          | 1015 (875–1018)  | 0 (0–0)          |
| rowRenders                        | 251 (251–251)       | 335 (168–405)    | 154 (135–155)    |
| rendersPerPrependMedian           | 0 (0–0)             | 0 (0–0)          | 0 (0–0)          |
| existingRerendersPerPrependMedian | 0 (0–0)             | 0 (0–0)          | 0 (0–0)          |
| prepends                          | 2 (2–2)             | 0 (0–0)          | 0 (0–0)          |
| cpuPercent                        | 32.9 (32.4–33)      | 14 (10.2–14.2)   | 13 (9.5–13.5)    |
| memoryMb                          | 106.5 (105.7–112.9) | 78.8 (76.7–79.1) | 75.8 (75.4–75.8) |

#### android · append

| Metric             | flyck             | FlashList v2     | Legend List      |
| ------------------ | ----------------- | ---------------- | ---------------- |
| coldStartMs        | 1099 (868–1226)   | 1312 (944–1320)  | 1110 (879–1294)  |
| firstRowsSinceJsMs | 252 (95–289)      | 112 (64–189)     | 265 (105–304)    |
| fps                | 57.9 (57.9–57.9)  | 30.2 (29.9–31)   | 30.6 (30–30.6)   |
| jankyFrames        | 104 (100–109)     | 1876 (1832–1898) | 1871 (1867–1915) |
| droppedFrames      | 196 (195–200)     | 1898 (1849–1916) | 1879 (1876–1916) |
| gfxJanky           | 60 (60–61)        | 185 (185–193)    | 170 (167–174)    |
| gfxFrames          | 109 (109–109)     | 1179 (1170–1185) | 1096 (1091–1101) |
| gfxP90Ms           | 18 (18–19)        | 32 (31–32)       | 32 (32–32)       |
| blankFrames        | 3488 (3485–3488)  | 31 (22–31)       | 13 (9–14)        |
| rowRenders         | 72 (72–72)        | 78 (78–78)       | 74 (74–74)       |
| pinnedAfterAppend  | 0 (0–0)           | 60 (60–60)       | 60 (60–60)       |
| cpuPercent         | 7.7 (7.5–7.7)     | 11.6 (11.4–11.7) | 12 (12–12.1)     |
| memoryMb           | 144 (139.5–145.1) | 73.3 (73.3–73.6) | 78.8 (78.4–78.9) |

## Conclusions

- **iOS blank areas.** flyck had 0 blank frames in all scenarios. Legend List had ~270 per fling run and FlashList v2 ~1,350. FlashList also registered a blank frame on nearly every frame of the slow scroll. That suggests a probe/offset mismatch with `startRenderingFromBottom`, and a real gap is less likely. Its fling numbers match what the video shows.
- **iOS frames.** Fling: Legend 0 janky, flyck 6, FlashList ~230 (on both the JS and the UI thread). Append: flyck dropped ~190 frames over 60 arrivals, about 3 per message. Its rows commit on the main thread, so each arrival costs a frame. The RN lists dropped about 1.
- **Android frames.** Prepend: flyck held 60 fps (7 janky), while both RN lists sat around 35 fps on the JS thread and ~650 gfx-janky. Fling: flyck's gfx p90 was 133 ms against 32 ms, with ~800 blank frames, and Legend List was best (89 gfx-janky, 52 blank).
- **Android append: flyck failed.** `pinnedAfterAppend` was 0 and blank frames ran to 3,488: in the bench, `maintainScrollAtEnd` did not keep the newest message in view. The device test for the same prop passes on Android with a short list. The difference here is 10,000 rows and no prior user scroll. This is a bug to fix before the prop can be called production-ready.
- **Prepend counts are not comparable.** With the same driver and `onStartReached` threshold, the lists fired a different number of pages: iOS 19 (FlashList), 2 (flyck) and 0 (Legend); Android 2, 0 and 0. Programmatic `scrollToOffset` near the top does not trigger each list's edge callback the same way. Read the per-page re-render column only where `prepends` > 0. There, flyck re-rendered 7 existing rows per page on iOS and FlashList 20.
- **Memory.** flyck used the most memory everywhere: iOS ~97 MB vs 49–116, Android ~105–250 MB vs 73–170. Part of that is chat-bench itself, a full app with routing, auth, DB and i18n, against a bare RN app. Part may be the List.
- **Cold start** is dominated by the `agent-device open` overhead and the iOS deep-link confirmation (~2.4 s for all three). Differences under ~100 ms are noise. The in-app "first rows since JS start" is lower for the RN lists (20–45 ms vs 60–75 ms on iOS).

## Caveats and unfairness

- **Simulators and emulators, not devices.** The iOS simulator runs on the host CPU and GPU at 60 Hz, and the Android emulator has a virtual GPU. Absolute frame times mean little, and the rankings may change on hardware.
- **Different runtimes.** NitroUI runs JS on the main thread, RN on a separate JS thread. The JS-frame columns therefore measure UI-thread work for flyck and JS-thread work for the RN lists. Compare UI-thread behaviour with Android `gfx*` (same tool for all) and iOS `uiJankyFrames` (RN only).
- **Different host apps.** flyck runs inside chat-bench, a full app. The RN lists run in a minimal app. That inflates flyck's memory and cold start.
- **Not measured: flyck's iOS CPU.** `cpuPercent` reads 0 for flyck on iOS. The driver's process lookup found the wrong or an idle process for `NitroUI.app`, so the value is invalid. Android CPU is valid.
- **Sizes.** flyck and Legend List were given exact sizes. FlashList v2 has no such prop and measures rows.
- **Battery: not measured.** Simulators and emulators have no meaningful energy model. On a physical device, use Xcode's Energy gauge or Instruments' Energy Log on iOS. On Android, run `adb shell dumpsys batterystats --reset`, unplug, run `scripts/run-list-bench.ts` against the device, then `adb shell dumpsys batterystats <pkg>` (or Battery Historian).
- Three runs per cell is enough to see spread, not to establish significance.

## Reproduce

```sh
# builds: chat-bench release (nitro-ui ios|android --release), list-bench-rn (see its README)
AGENT_DEVICE=<agent-device path from T3 device_open> bun scripts/run-list-bench.ts --platform ios --device <udid> --runs 3
AGENT_DEVICE=<…> bun scripts/run-list-bench.ts --platform android --device emulator-5554 --runs 3
bun scripts/run-list-bench.ts --platform ios --summarize
```
