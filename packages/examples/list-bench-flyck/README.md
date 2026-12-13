# list-bench-flyck

The flyck app of the list benchmark (`docs/research/list-benchmark.md`): one chat screen on flyck's
`List` (`src/routes/bench.tsx`) and nothing else, no database, i18n, telemetry or devtools. Its
siblings `list-bench-flashlist` and `list-bench-legendlist` run the same rows, data and workload
(`src/bench/benchData.ts`, shared by all three) on FlashList v2 and Legend List, and all three carry
the same native probe (`BenchNativeProbe` in `ios/NitroUI/AppDelegate.swift` and the Android
package).

```sh
bun install
./node_modules/.bin/nitro-ui ios --device <udid> --release
./node_modules/.bin/nitro-ui android --device <serial> --release
```

Open `listbenchflyck://bench?scenario=cold|scroll|fling|slow|prepend|append&run=N`, or run
`scripts/run-list-bench.ts` from the repository root. Bundle id / application id:
`dev.flyck.listbench.flyck`.

## Interpreting device results

Use the same build and device profile across runs. Pass `--max-load 12` to the driver on the
32-core benchmark Mac and keep native builds idle through the last scenario. Discard runs
whose recorded `hostLoad` exceeds the limit. Compare several runs and report the median.

Android results include the running guest's renderer, online CPU count, uptime, display rate
and debuggable flag under `environment` when available. A headless launcher can override
the virtual device's graphics preference. Treat a missing renderer as unknown. Group results
by configuration before comparing performance. On Android 10 and newer with hardware
accelerated views, the native probe timestamps the first submitted frame that fills the
viewport at the end of the list. Older builds only report the first JavaScript mount.
