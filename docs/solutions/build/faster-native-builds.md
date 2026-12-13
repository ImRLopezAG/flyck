# Faster native builds (CI and local)

Nearly all of the `minimal-app` CI time is the native compile inside `bun run check:minimal`
(Hermes, Nitro modules, the NDK). Measured on PR #14:

| Job                   | Before    | After, cold cache | After, warm cache |
| --------------------- | --------- | ----------------- | ----------------- |
| minimal-app (ios)     | 27–36 min | ~19 min           | ~17–18 min        |
| minimal-app (android) | 24–32 min | ~18–19 min        | ~8 min            |

Pull requests check the changed files on Linux. The install skips lifecycle scripts so it
cannot prepare native projects. Pushes to `main` run workspace builds, type-aware lint,
typechecks, the full test suite, packaging, both native builds and the iOS simulator.
The release workflow requires successful CI on the exact push commit.

## What CI does (`scripts/ci-native-cache.sh`)

- **One architecture per platform.** Nitro UI builds `arm64-v8a,x86_64` on Android and, for
  `generic/platform=iOS Simulator`, both simulator slices on iOS. A build-only check needs one:
  Android sets `ORG_GRADLE_PROJECT_nitroUIAbis=arm64-v8a`; iOS uses `XCODE_XCCONFIG_FILE` with
  `ARCHS = arm64` and `COMPILER_INDEX_STORE_ENABLE = NO`.
- **ccache for the NDK build.** CMake reads `CMAKE_C(XX)_COMPILER_LAUNCHER=ccache` from the
  environment. `CCACHE_BASEDIR=/` and `CCACHE_NOHASHDIR=true` keep hits across the fresh
  `mkdtemp` app each run (a `$TMPDIR` base misses because it resolves through `/private`).
- **ccache does not help iOS.** Xcode compiles C/C++ with Clang modules; ccache reports them as
  "Could not use modules" and depend mode got 0 hits, so iOS gets only the architecture change.
- `gradle/actions/setup-gradle` and a bun install cache.

## Local quick wins

- Android: `export ORG_GRADLE_PROJECT_nitroUIAbis=arm64-v8a` (Apple silicon emulator or a
  modern device) before `nitro-ui android` roughly halves a clean native build. Use the default
  for anything you ship. Add `CMAKE_C_COMPILER_LAUNCHER=ccache CMAKE_CXX_COMPILER_LAUNCHER=ccache`
  (`brew install ccache`) to make clean rebuilds after `.nitro` is wiped cheap.
- iOS: `nitro-ui ios --device <udid>` already builds only the active arch (`ONLY_ACTIVE_ARCH`).
  `--build-only` without a device builds both simulator slices; pass a device to avoid that.
- Keep `.nitro/build` (derived data) and `~/.gradle` between builds; incremental builds are
  far cheaper than any cache.
- `flyck release` sets its own ABIs: Android release builds are arm64-v8a only by default (it
  passes `-PnitroUIAbis`), and `--abis arm64-v8a,x86_64` keeps x86_64. Don't rely on the
  environment overrides above for a release.
