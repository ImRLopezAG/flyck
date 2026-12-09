# list-bench-rn

A bare React Native 0.88.1 app (New Architecture) for the list benchmark in
`docs/research/list-benchmark.md`: one chat screen built twice, with FlashList v2 (2.3.3) and
Legend List (3.9.4). The data, row geometry and workload come from
`../chat-bench/src/bench/benchData.ts`, which chat-bench's flyck variant (`/bench`) also uses.

It is outside the Bun workspace (`!packages/examples/list-bench-rn` in the root `package.json`),
lint and format, and has its own npm install:

```sh
npm install --workspaces=false
(cd ios && pod install)
# iOS Release for the simulator
xcodebuild -workspace ios/ListBenchRN.xcworkspace -scheme ListBenchRN -configuration Release \
  -sdk iphonesimulator -derivedDataPath /tmp/flyck-bench/rn-ios-build build
# Android Release (signed with the debug key, as the template does)
(cd android && ./gradlew assembleRelease)
```

Open `listbenchrn://bench?list=flash|legend&scenario=cold|fling|slow|prepend|append&run=N`, or run
`scripts/run-list-bench.ts` from the repository root. Metro, if you need it for a debug build,
runs on port 8088 (`npm start`). Bundle id / package: `dev.flyck.listbenchrn`.
