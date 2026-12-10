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
