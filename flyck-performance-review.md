# Flyck performance and framework review

> Historical measurements from the December 13 alpha review. Local logs and emulator settings refer to that test machine. See the [alpha rollout](<apps/docs/content/docs/(framework)/alpha-rollout.mdx>) for the later GPU-backed runs and the [CI workflow](.github/workflows/ci.yml) for current checks.

## Lint and lifecycle verification · 13 December 2026

All 99 workspace lint warnings were resolved without rule changes or new suppressions. Strict lint checked 1,423 files under 111 rules with zero diagnostics. The uncached run passed all 86 tasks, 2,370 package tests and 17 script tests. Version consistency, formatting and whitespace checks passed.

The changes preserve method receivers, await 27 asynchronous test cleanups, share one native clipboard callback across readers and reuse a single traversal context per widget render. Subscriber exceptions no longer block widget persistence or other feature flag listeners. The drawer distinguishes missing parameters from the string `"undefined"`. Release commands reject blank and non-string app names before generating files.

The final JavaScript bundle ran against the existing Debug native builds. Android passed 56 tests and iOS passed 57 across seven suites. The extra iOS case exercises a hosted control. The camera harness was type-checked but omitted from the device run because its fixtures change device permissions. Separate bundler and runtime warnings, including Bun's moduleSuffixes warning, remain outside the lint count.

## Cross-platform follow-up · 13 December 2026

These measurements used the working tree of `integration/round-3`. These results supersede the earlier measurements below where the scope overlaps.

### Findings and fixes

- **Consent.** A telemetry send could resume delivery to a second adapter after revocation followed by a new grant. [Delivery](packages/telemetry/src/queue.ts) now checks whether the batch still belongs to the current consent period. [Router instrumentation](packages/telemetry/src/connect.ts) drops open views, traces and preload data at revocation and skips screen property callbacks without consent. The client also clears identity and breadcrumbs. An adapter already handling a request can still finish that request.
- **Offline data.** [Queue restore and persistence](packages/flyck/src/state/sync.ts) now recover intact pending and failed rows from a damaged array, ignore completed rows and reuse mutations still present when a Query client reconnects. This avoids starting a second retry for the same saved ID. A server still needs idempotency keys for a process death between commit and acknowledgement.
- **Navigation and sockets.** [Router disconnect](packages/flyck/src/router/createRouter.ts) stops queued launch URLs, later restore steps and pending hydration callbacks. Restore rejects malformed outlet maps and invalid path prefixes. [Socket reconnection](packages/flyck/src/socket/socket.ts) cancels backoff offline, respects offline foreground transitions and resumes when an active window replaces a background primary. A failed socket constructor now releases its subscriptions.
- **Images and flags.** [Image loading](packages/image/src/cache.ts) retries missing files without doubling failed downloads. Prefetch validates all URLs before starting work. Both [Swift](packages/image/ios/HybridImageCache.swift) and [Kotlin](packages/image/android/src/main/java/com/margelo/nitro/flyck_image/HybridImageCache.kt) move temporary file cleanup and cache path preparation off the calling thread. [Feature flags](packages/flags/src/store.ts) can refresh again after a provider throws synchronously.
- **Build reliability.** A repeated parallel build caught a list benchmark type check loading a Chat plugin while its output was being replaced. Each example now [generates only its own routes](scripts/generate-example-trees.ts) during type checking. The root command still generates all three examples.

### Performance and verification

For 50 new offline writes behind 1,000 existing 100-byte payloads, entry encodes fell from 102,500 to 50. The median enqueue time went from 37.21 ms to 7.38 ms over three runs per version. The final run set measured 7.38, 6.68 and 7.71 ms. The test used Bun, TanStack Query, mocked native bindings and in-memory storage. Each change still assembles and writes a complete snapshot to preserve crash durability. The timing excludes native disk costs and gives no estimate of frame rate.

The uncached workspace run passed all 86 tasks, including 2,364 tests across 30 packages. All 17 script tests passed. Formatting, whitespace, lint and version checks passed. That run preceded the cleanup of the 99 lint warnings. The queue benchmark runs against the local checkout.

The rebuilt iOS Simulator and Android emulator each passed 67 tests across 14 suites. The final Android rerun rebundled the last queue change and passed all 67 again. Coverage included app lifecycle, database, offline sends, restoration, deep links, sockets, telemetry, images, lists and navigation. These Debug runs used simulated devices. Physical hardware, live third-party services and hosted CI remain unverified.

The Android profiles still reported SwiftShader after the T3 restart. The iOS simulator had a GPU client. The framework work does not change the hub's renderer selection.

## Earlier implementation and verification update

The findings below describe the original review. The fixes were tested on `integration/round-3` before commit. Three agents worked on offline persistence, list rendering, and Chat startup and DevTools while the main review covered emulator profiles, CI, native probes and integration.

- **Offline writes.** Concurrent Query clients using one storage adapter now share one saved snapshot. Register every stored mutation handler on the first client that starts after relaunch. The outbox now reports terminal errors during replay. The same Bun host test with 1,000 short pending mutations and an in-memory store went from a median 194.5 ms to 1.5 ms across three runs each. Serializations fell from one million to 1,000. A live enqueue still serializes a snapshot for durability.
- **Rendering.** Chat restores saved messages in one update. In a host fixture, 1,500 messages went from 1,501 snapshots to one. iOS reuses unchanged cell bindings and the shared list avoids redundant allocation and visibility scans. New cells still render synchronously and generic lists still prepare row descriptors to support exact positioning.
- **Startup and tooling.** Chat overlaps its secure read with database initialization, loads privacy preferences before displaying a signed-out screen and waits for chat state before signed-in use. The inspector batches snapshots while retaining discrete events. Turbo excludes native caches from docs inputs and builds the UI plugin before loading it in tests.
- **Checks.** All 86 workspace tasks passed with cache reuse, plus 17 script tests. Lint passed with warnings. Formatting, version consistency and whitespace checks passed. The updated CI builds the packed starter for both platforms on code PRs and runs a focused iOS suite on code PRs, main and weekly. The hosted workflow itself was not run.
- **Device tests.** iOS and Android each passed 36 tests covering navigation, list behavior, persistence and row binding. Debug text row binding p95 was 2.96 ms on iOS and 2.73 ms on Android. This measures render through layout effect. Rebuilding Android Chat resolved an earlier failure caused by a stale APK missing the native list.
- **Android Release.** Recorded results show the first full viewport 96 ms after the cold scenario began rendering in JavaScript, 758 ms after the driver initiated launch. The append run stayed pinned through 60 of 60 messages, with 60 FPS, no native blank frames and no dropped frames. The initial slow-scroll run exceeded the host-load limit and is excluded from comparison. Three repeat runs had a median 58.2 FPS with 37 dropped frames per 20 seconds (range 30–123). Slow scrolling remains inconsistent with software graphics.
- **Emulator configuration.** Four offline AVD profiles now request host GPU rendering. The benchmark phone was raised from one to four virtual cores, verified in the guest. The existing T3 Device Hub passed `-gpu auto`, and both booted Android profiles still reported software rendering. The current macOS login session now has `EXPO_DEVICE_HUB_EMULATOR_EXTRA_ARGS=-gpu host` set with launchctl for newly launched hubs. A full T3 relaunch and fresh emulator boot are needed to check whether the launcher honors it. This environment override affects newly launched Device Hubs in this login and expires at logout. Undo it with `launchctl unsetenv EXPO_DEVICE_HUB_EMULATOR_EXTRA_ARGS`. The original profiles are saved under flyck-avd-xge59s7d. No device data was wiped.

## Original audit

13 December 2026 · Source [Flyck](README.md) at `4d66a47a`, integration/round-3. The T3 project root contains a starter README and icon. The active source checkout supplied the framework, tests and prior device measurements.

## Why a fast Mac can feel slow

The M3 Ultra has 32 CPU cores and 512 GiB RAM. The initial one-minute load average was 2.89, with zero swap used. Android's acceleration check passed for Apple Hypervisor.Framework. All five virtual devices use ARM64. CPU virtualization and graphics acceleration are separate. The saved **effective** hardware profiles give the strongest lead.

| Android virtual device | Virtual CPUs | Last renderer      | Guest RAM |
| ---------------------- | -----------: | ------------------ | --------: |
| Medium_Phone_API_37.0  |            1 | Lavapipe, software |     4 GiB |
| flyck-device-tests     |            4 | Lavapipe, software |     4 GiB |
| flyck-ui-shared        |            4 | Lavapipe, software |     4 GiB |
| flyck-appsize          |            4 | Lavapipe, software |     4 GiB |
| flyck-device-apis      |            4 | Host               |     4 GiB |

Each device has a 1080 × 2400 display. The four software profiles all recorded headless launches with automatic GPU selection. The installed device hub passes those flags. The host-rendered profile had a different launch path. Check launch arguments and effective hardware after boot. The editable profile alone can mislead.

No emulator or simulator was booted during inspection. These are last-run records. The following frame measurements come from the project's existing Release tests. No new live frame trace, GPU comparison or panel latency measurement was made.

- [Same-build Android comparison](docs/research/list-benchmark.md) found about 10 ms of RenderThread work per frame on the single-core software setup. A 60 Hz frame lasts 16.7 ms. After a cold boot, median dropped frames fell from 91 to 29 in slow scroll, 141 to 66 in prepend and 210 to 73 in scroll. This shows sensitivity to emulator state. The test did not isolate the GPU mode.
- Concurrent native builds previously pushed a run to 2 fps across all three list implementations. This is a separate intermittent risk. Host load was low at inspection. Available disk space was about 59 GiB, worth monitoring during builds.
- Android graphics settings cannot explain iOS stutters. When both platforms feel slow, compare native frame timestamps against panel delivery. A smooth native trace with a lagging panel points toward capture, encoding or transport. Neither the panel nor iOS was established as the cause here.

## Framework findings in priority order

1. **Prevent loss of pending writes.** [Offline sync](packages/flyck/src/state/sync.ts) uses one storage key while [connections](packages/flyck/src/state/sync.ts) maintain independent queues. The independent reviewer connected two Query clients before enqueueing one offline write on each. Both remained in memory, but the second replaced the first in storage. Enforce one owner or namespace by stable queue identity with migration. Test a restart with both clients and verify delivery exactly once per deduplication ID on a deduplicating server.
2. **Batch offline restoration.** [Restore](packages/flyck/src/state/sync.ts) registers each saved mutation while the subscriber is active. Each addition [serializes the entire outstanding queue](packages/flyck/src/state/sync.ts) before comparing strings. The independent Node test counted 1,000,000 entry serializations for 1,000 pending writes. In a separate Bun test with real Query, offline networking, mocked native bindings and in-memory storage, median connection times over three runs were 5.3 ms for 100, 50.6 ms for 500 and 194.5 ms for 1,000 short writes. These are host timings. Suppress intermediate persistence and refresh during restore, then reconcile once. Preserve crash durability for new writes, including [synchronous Android commits](packages/flyck/android/src/main/java/com/margelo/nitro/flyck/HybridDurableStore.kt). Test empty, large and failed queues, cancellation and process death.
3. **Report failures after relaunch.** [Outbox](packages/db/src/outbox.ts) registers the mutation function, while the error callback belongs to the original enqueue promise. A restored mutation lacks that promise. Register terminal error reporting with the mutation defaults and remove duplicate reporting. Test one callback on final failure after restart and none on a successful retry. This finding comes from source review.
4. **Reduce first-screen list work.** [Android](packages/list/android/src/main/java/com/margelo/nitro/flyck_list/FlyckList.kt) and [iOS](packages/list/ios/FlyckList.swift) synchronously render cells. [Earlier iOS profiling](docs/research/list-benchmark.md) attributed about 35 ms on the main thread to a 10,000-row first snapshot, including 12 ms building and transferring rows and 14 ms rendering twelve cells. [DataList](packages/ui/src/List.tsx) still scans prior items to recognize single inserts. Separators or changed configuration can trigger a full rebuild. Prototype sending only visible rows plus overscan and expose explicit insert operations for known changes. Verify anchors, accessibility, blank frames and memory. The [later iOS append test](docs/research/list-benchmark.md) recorded zero dropped frames, superseding the report's opening summary.
5. **Separate application startup from router startup.** [Chat](packages/examples/chat-bench/src/app/__root.tsx) waits for [database state](packages/examples/chat-bench/src/lib/persist.ts). [First load](packages/flyck/src/entry/firstLoad.ts) also waits for launch, language readiness and router idle. Time each stage alongside native first draw. Keep privacy and session checks in place. Defer optional work only where traces show a benefit. In development, measure [full inspector snapshots](packages/devtools/src/client.ts) with the panel attached and detached before optimizing them.
6. **Catch regressions before release.** [CI](.github/workflows/ci.yml) skips native starter builds on PRs. The [starter check](scripts/minimal-app-check.ts) builds without exercising launch and navigation. Add a device smoke test for native changes and scheduled performance runs on fixed profiles. Extend the [driver](scripts/run-list-bench.ts) to record renderer, CPU count, uptime, build mode, refresh rate and first visible Android rows. Keep the existing host-load gate.

## Recommended verification sequence

1. Use one Android device and a fixed Release build. Cold-boot each configuration without wiping data. Start with the current single-core software setup, change only the CPU count to four, then test four cores with host graphics where supported. Verify effective settings each time. Keep resolution and RAM fixed. If the hub still selects software, record that as a failed configuration change.
2. Run at least three repetitions per configuration with no concurrent builds. Use the existing benchmark's load gate of 12 for comparability. Record median and range for first visible rows, dropped frames, frame p90, blank frames and memory. Include Android Settings and a minimal Flyck screen as controls. Check graphics correctness and camera behavior before adopting a new default.
3. Repeat on iOS and a physical phone. Compare Release with Debug and native presentation with streamed output. Use a real phone as the reference for shipping decisions.
4. Address queue ownership and restore complexity independently of graphics results. Add regression tests before optimizing list and startup paths.

## Verification performed

The workspace test command passed all 15 script tests and 52 Turbo tasks, including 32 cache hits. These checks do not exercise native frame delivery. The review covered host configuration, existing device traces, startup, routing, list rendering, development tooling, persistence, offline replay and CI. It was a targeted framework audit, not an exhaustive certification of every package. No source, emulator settings or installed apps were changed.
