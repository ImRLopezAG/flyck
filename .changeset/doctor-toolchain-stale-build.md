---
"flyck": minor
---

`flyck doctor` now checks what breaks a build before it runs: Xcode and `xcode-select`, the Swift that the linked Swift packages need, the iOS Simulator runtime, the Android SDK, platform, NDK, CMake and build-tools that the Gradle files ask for, a JDK that Gradle accepts, and the pinned Bun and Node. It fails a stale native build, such as `@flyck/list` installed without relinking, and a local build older than the last native module change. It also checks Nitro UI and peer versions, `patchedDependencies` that no longer match the installed version, `app.json` plugins from missing packages, missing required plugins and missing iOS usage strings. Each line is `pass`, `warn`, `fail` or `skip`, with the fix. `--json` prints the report for CI, `--platform` and `--skip-toolchain` narrow it, and any failure exits 1. The `@flyck/*` version check no longer flags private workspace packages.
