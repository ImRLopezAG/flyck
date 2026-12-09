# list-bench-flashlist

The FlashList v2 app of the list benchmark (`docs/research/list-benchmark.md`): a bare React Native
0.88.1 app (New Architecture) with one chat screen built on `@shopify/flash-list` 2.3.3, and nothing else. Its
siblings are `list-bench-flyck` (flyck `List`) and the other React Native app; all three share
`../list-bench-flyck/src/bench/benchData.ts` (data, row geometry, workload) and the same native
probe (`BenchNativeProbe` in the iOS AppDelegate and the Android package: UI-thread frames and the
visible blank area).

It is outside the Bun workspace (excluded in the root `package.json`), lint and format, and has its
own npm install:

```sh
npm install --workspaces=false
(cd ios && LANG=en_US.UTF-8 pod install)
# iOS Release for the simulator
xcodebuild -workspace ios/ListBenchRN.xcworkspace -scheme ListBenchRN -configuration Release \
  -sdk iphonesimulator -derivedDataPath /tmp/flyck-bench/rn-ios-build-flashlist build
# Android Release (signed with the debug key, as the template does)
(cd android && ./gradlew assembleRelease)
```

Open `listbenchflash://bench?scenario=cold|scroll|fling|slow|prepend|append&run=N`, or run
`scripts/run-list-bench.ts` from the repository root. Metro, for a debug build, runs on port 8088
(`npm start`). Bundle id / application id: `dev.flyck.listbench.flashlist`.
