# What the native list costs in binary size

Research note, 2026-12-11. Nitro UI 0.6.0, React Native 0.89.0, FlashList 2.3.3, Legend List 3.9.4.
Release builds on both platforms, measured from the artifacts. KiB is 1,024 bytes, MiB 2^20 bytes.

**Short version.** flyck's native list (`FlyckListView`, its cell and the nitrogen bindings) adds
**62.5 KiB to the arm64 Android download and 83.1 KiB to the zipped iOS app**. Installed, that is
208 KiB of APK (197 KiB of `libNitroUIRuntime.so`, 38 KiB of dex) and 256 KiB of iOS executable.
Before this change every app paid it, hello-world and the create-flyck starter included, because
`@flyck/ui` holds it and every app depends on `@flyck/ui`. The JavaScript side was already free for
apps that don't import `List`. For scale, FlashList adds 41 KiB (Android download) and 54 KiB (iOS
zipped) to a React Native app, Legend List 105 KiB and 133 KiB, all of it JavaScript. This PR moves
the native view into its own package, `@flyck/list`. hello-world drops by exactly the amounts above,
and chat-bench still builds on both platforms. Recommendation: keep the native list and ship it in
`@flyck/list` (below).

## How it was measured

- **flyck apps:** `flyck release android --unsigned` (AAB) and `--apk`, and `flyck release ios
  --unsigned`, on the defaults: arm64 only, slim runtime library, stripped. The Android download is
  `bundletool get-size total --dimensions=ABI`, the MAX column for arm64-v8a. On iOS the figures are
  the `.app` from the archive: its executable, and the `.app` zipped with `ditto` (a download
  estimate; the App Store encrypts the executable, so read it as a relative number). Per-entry sizes
  come from the APK's zip entries (uncompressed).
- **"Without the list"** was a local build, not committed: `src/specs/FlyckList.nitro.ts`,
  `FlyckList.kt`, `RenderAhead.kt` and `FlyckList.swift` deleted, and nitrogen run again, which
  removed the 62 generated `FlyckList*` files and the list's registration in `FlyckUiOnLoad.cpp` and
  `FlyckUiAutolinking.cpp`. `RowGestures.kt`/`.swift` and `StrandedLayout.kt` stayed: they back
  `ContextMenu`, `SwipeActions` and `Refresh` and the Android controls, which apps use without a list.
- **React Native apps:** `list-bench-flashlist` and `list-bench-legendlist`, stock 0.89 template.
  Android `bundleRelease` and `assembleRelease` with `-PreactNativeArchitectures=arm64-v8a`, so they
  compare with flyck's arm64-only output; R8 stays off, as in the template. iOS `xcodebuild archive`,
  Release, generic iOS device, unsigned. "Without the list" is the same app with the list replaced
  by a `ScrollView` that maps every row, so the list library is no longer imported.
- One build per variant. Sizes are deterministic: the `@flyck/list` build of hello-world came out
  byte-identical to the hand-made "without the list" build (same APK, AAB and executable sizes).

## Results

### flyck: hello-world with and without the native list

| hello-world (Nitro UI)                    |    with list | without list |           delta |
| ----------------------------------------- | -----------: | -----------: | --------------: |
| Android APK (arm64)                       | 28,234,259 B | 28,021,267 B |   **208.0 KiB** |
| `libNitroUIRuntime.so` (arm64)            | 13,266,016 B | 13,063,920 B |       197.4 KiB |
| Dex (uncompressed / in the APK)           |  3,047,928 B |  3,009,456 B | 37.6 / 16.9 KiB |
| AAB                                       | 21,014,275 B | 20,855,482 B |       155.1 KiB |
| **Android download, arm64**               | 11,037,856 B | 10,973,864 B |    **62.5 KiB** |
| JS bundle (`main.js`)                     |    299,136 B |    299,136 B |               0 |
| iOS executable (`.app` has no frameworks) | 15,686,008 B | 15,423,832 B |   **256.0 KiB** |
| **iOS `.app` zipped**                     |  5,425,122 B |  5,340,035 B |    **83.1 KiB** |

The list's C++ bindings compile into `libNitroUIRuntime.so`, so that is where most of the Android
cost lands; the Kotlin is 38 KiB of dex after R8. On iOS the Swift and the bindings link into the one
executable. The JS bundle is identical: hello-world doesn't import `List`, and its bundle holds no
`FlyckList` string (the only `flyck_ui.` view it names is the hosting probe). `@flyck/ui`'s
registration entry (`register.ts`) imports `Button`, `Alert`, toasts and the hosting probe, not
`List`.

What `List`'s own JavaScript costs an app that does use it: list-bench-flyck with its `List` replaced
by Nitro UI's `ScrollView` has a 12.4 KiB smaller Hermes bundle (333,384 → 320,672 B; 9.8 KiB of
Android download). It is small because the recycling and data source come from `nitro-ui-renderer`'s
`List`, which every Nitro UI app ships anyway.

### FlashList and Legend List in their React Native apps

| Library (React Native 0.89) | Android APK | Android download (arm64) | iOS `.app` | iOS zipped |
| --------------------------- | ----------: | -----------------------: | ---------: | ---------: |
| FlashList v2 2.3.3          |    89.3 KiB |                 40.9 KiB |  112.1 KiB |   53.8 KiB |
| Legend List 3.9.4           |   172.9 KiB |                104.8 KiB |  220.7 KiB |  132.7 KiB |
| flyck native list           |   208.0 KiB |                 62.5 KiB |  256.0 KiB |   83.1 KiB |

Neither library has native code: neither package has an `android/` or `ios/` folder, autolinking finds
no dependency, and every `.so`, the dex and every iOS framework are byte-identical with and without
the list. All of their cost is the Hermes bundle (iOS bundles are larger than Android's for the same
code). Installed, flyck's list is a little larger than Legend List (208 against 173 KiB on Android, 256
against 221 KiB on iOS). In download it sits between the two libraries on both platforms. The difference is where it lands: a React
Native app pays for FlashList only if it installs it, while before this PR every flyck app paid for
flyck's list.

### Whole apps, for the runtime difference

| App                                       | APK (arm64) | Android download (arm64) | iOS `.app` | iOS zipped |
| ----------------------------------------- | ----------: | -----------------------: | ---------: | ---------: |
| hello-world, before (list in `@flyck/ui`) |   26.93 MiB |                10.53 MiB |  15.28 MiB |   5.17 MiB |
| hello-world, `@flyck/list` split          |   26.72 MiB |                10.47 MiB |  15.03 MiB |   5.09 MiB |
| list-bench-flyck (with `@flyck/list`)     |   27.05 MiB |                10.62 MiB |  15.42 MiB |   5.27 MiB |
| list-bench-flashlist (React Native)       |   17.61 MiB |                 9.03 MiB |  17.49 MiB |   5.19 MiB |
| list-bench-legendlist (React Native)      |   17.69 MiB |                 9.10 MiB |  17.60 MiB |   5.26 MiB |
| chat-bench (every feature, split)         |   52.48 MiB |                20.11 MiB |  35.11 MiB |  12.59 MiB |

The same chat screen costs 1.5–1.6 MiB more to download on Android under Nitro UI than under React
Native, and about the same on iOS (2.1 MiB smaller installed). That gap is the runtime, not the list:
Cronet (6.2 MiB installed), the Static Hermes framework code and the rest listed in
[app-size.md](app-size.md). The React Native APKs are smaller installed but R8 is off in their
template (11.3 MiB of dex against flyck's 2.9 MiB).

## Against the runtime numbers

From the fifth benchmark round ([list-benchmark.md](list-benchmark.md)), flyck's list against the
better of FlashList v2 and Legend List:

- **Blank area:** none on screen in any scenario on either platform. FlashList shows 129 blank frames
  in the iOS fling; on Android, 544 (FlashList) and 509 (Legend List) in the fling and 147 in
  FlashList's scroll.
- **iOS CPU:** scroll 21.1% against 28.0%, fling 19.3% against 29.4% (FlashList 44.2%), slow 12.1%
  against 16.3%, prepend 13.2% against 19.5%.
- **Android memory:** scroll 85.5 MB against 110, fling 82.9 against 117, prepend 68.1 against 73.9.
- **Losses:** iOS time to first rows, 60–73 ms against 10–36 ms in every scenario; iOS memory in most
  scenarios; Android slow scroll and prepend (33 and 47 dropped frames against 0, and 47–49% CPU
  against 11–19%; traced to drawing every vsync on a single-core emulator); Android memory in cold,
  slow and append.

These are what the 62–83 KiB of download buy. What the native view adds over Nitro UI's own
`ListView` (exact item sizes, the kept reading position, anchoring that yields to a drag,
`scrollToOffset` and scroll metrics) is what chat-style screens need; without it, `List` falls back
to Nitro UI's view and loses them.

## Recommendation

**Keep the native list, and ship it only to apps that render one.** Its cost is in line with what a
React Native app pays for FlashList or Legend List, and it buys the benchmark's no-blank-area and
lower-CPU results and the chat behaviours above. What wasn't justified was charging it to every app:
for hello-world it was 0.6% of the Android download and 1.6% of the zipped iOS app, for a feature it
never used.

This PR does that split:

- `@flyck/list` (new) holds the native view: the spec, `FlyckList.kt`, `RenderAhead.kt`,
  `FlyckList.swift` and their nitrogen output, registered as `flyck_list.FlyckListView`.
  `FlyckList.swift` now carries its own copy of the 3-line `report` helper it used from `@flyck/ui`.
- `List` stays in `@flyck/ui` with the same API. It looks up `flyck_list.FlyckListView`. If the
  package isn't installed, it renders on Nitro UI's `ListView`, as it already did for non-flyck
  lists, and warns once in development.
- chat-bench and list-bench-flyck depend on `@flyck/list`. hello-world and the create-flyck starter
  don't. `scripts/minimal-app-check.ts` already fails if the starter links any `@flyck/*` native
  module outside `flyck`, `@flyck/ui` and `@flyck/style`, so the list can't creep back into it.
- Checked: hello-world matches the "without the list" build byte for byte on both platforms;
  list-bench-flyck and chat-bench build Release on both platforms, and their artifacts contain
  `flyck_list.FlyckListView` (hello-world's don't); `@flyck/ui` (125) and `@flyck/list` (2) unit
  tests pass. Not run on a device.

What it costs: an app that renders `List` now needs `bunx flyck add list`, and forgetting it degrades
the list without failing the build (the dev warning is the only signal). The package also exists
only until Nitro UI takes the fixes (`docs/upstream/nitro-ui-list.md`); then it is deprecated and
`List` goes back to Nitro UI's view. If a new package name for a temporary view isn't wanted, leave
the list in `@flyck/ui`: the cost is the 62.5 KiB / 83.1 KiB above, paid by every app.

## Reproduce

```sh
cd packages/examples/hello-world
BUNDLETOOL_JAR=…/bundletool.jar bunx flyck release android --unsigned --report-size
bunx flyck release android --unsigned --apk
bunx flyck release ios --unsigned --report-size
java -jar bundletool.jar build-apks --bundle android/app/build/outputs/bundle/release/app-release.aab --output app.apks
java -jar bundletool.jar get-size total --apks app.apks --dimensions ABI

cd ../list-bench-flashlist   # and list-bench-legendlist
npm install --workspaces=false && (cd ios && pod install)
(cd android && ./gradlew -PreactNativeArchitectures=arm64-v8a :app:bundleRelease :app:assembleRelease)
(cd ios && xcodebuild -workspace ListBenchRN.xcworkspace -scheme ListBenchRN -configuration Release \
  -destination generic/platform=iOS -archivePath /tmp/rn.xcarchive archive CODE_SIGNING_ALLOWED=NO)
```
