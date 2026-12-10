# App size

Research note, December 2026. Flyck on Nitro UI 0.4.0 (Hermes, rolldown), measured on release builds
made with `flyck release` and broken down with `flyck size`. Sizes are MB (2^20 bytes).

- **Android download** is `bundletool get-size total --dimensions=ABI`, MAX column, for arm64-v8a:
  what Play sends to a phone.
- **APK** is the universal `--apk` artifact, which carries every ABI the build includes.
- **iOS download estimate** is the arm64 `.app` zipped with `ditto`. The App Store's own figure differs
  (it encrypts the executable, which compresses worse), so read it as a relative number.

## Results

### Android

| App                                       | APK before | APK after | AAB before | AAB after | arm64 download before | arm64 download after |
| ----------------------------------------- | ---------: | --------: | ---------: | --------: | --------------------: | -------------------: |
| hello-world (Flyck)                       |       67.7 |  **26.8** |          – |      19.9 |                     – |             **10.5** |
| list-bench-flyck                          |          – |         – |          – |      20.0 |                     – |             **10.6** |
| chat-bench (Flyck, every feature)         |      120.4 |  **52.3** |       76.0 |  **37.9** |                  21.5 |             **20.1** |
| list-bench-flashlist (React Native 0.88)  |       52.2 |           |       36.7 |           |                   9.1 |                      |
| list-bench-legendlist (React Native 0.88) |       54.8 |           |       36.8 |           |                   9.2 |                      |

"Before" is `flyck release` as it was: arm64 + x86_64, the runtime library exporting every symbol.
`flyck release android --abis arm64-v8a,x86_64 --no-slim-native` still builds it. The React Native
apps are the stock 0.88 template: four ABIs, R8 off, Hermes on.

### iOS

| App                                      | .app before | .app after | zipped before | zipped after |
| ---------------------------------------- | ----------: | ---------: | ------------: | -----------: |
| hello-world                              |        15.1 |       15.1 |           5.1 |          5.1 |
| chat-bench                               |        37.7 |   **34.8** |          13.1 |     **12.5** |
| list-bench-flashlist (React Native 0.88) |        20.2 |            |           5.7 |              |

hello-world embeds no framework, so the iOS change doesn't touch it. On iOS a Flyck app starts smaller
than React Native's: the whole Flyck runtime links into one dead-stripped executable (14.8 MB), where
React Native ships React.framework (11.4 MB), hermesvm.framework (6.1 MB) and its dependencies (1.2 MB).

## What a Flyck app is made of

hello-world, arm64, after the changes (`flyck size`):

| Part                                                                                       | Android |                                    iOS |
| ------------------------------------------------------------------------------------------ | ------: | -------------------------------------: |
| Nitro UI runtime (Nitro UI, Nitro modules, Yoga, networking, Static Hermes framework code) |   12.55 | 14.8 (app executable, all native code) |
| Cronet (Nitro UI's `fetch` transport)                                                      |    6.20 |                  – (uses NSURLSession) |
| Hermes VM                                                                                  |    3.35 |                      in the executable |
| libc++, fbjni, jsi                                                                         |    1.60 |                                 system |
| Dex (Kotlin/Java, after R8)                                                                |    ~2.9 |                                      – |
| Hermes bytecode (`main.js` / `main.hbc`)                                                   |    0.30 |                                   0.30 |
| Resources, images                                                                          |    ~1.6 |                                   0.04 |

Inside the Android runtime library (chat-bench, `bloaty -d compileunits` on the unstripped build):
the framework JavaScript compiled ahead of time to C by Static Hermes is 3.45 MB, Nitro UI's renderer
3.0 MB, `@flyck/ui` 2.4 MB, networking 1.5 MB, navigation 1.3 MB, `flyck` 1.0 MB, Nitro UI core 0.8 MB
and each `@flyck/*` feature module 0.03 to 0.6 MB. Before the change, the dynamic symbol tables took
another 4.3 MB: 32,859 exported C++ symbols in `.dynstr`, `.dynsym`, `.gnu.hash` and the PLT.

Feature modules bring their own libraries, and only when the app uses them:

| Module             | Library                            | Android (arm64) |                        iOS |
| ------------------ | ---------------------------------- | --------------: | -------------------------: |
| `@flyck/db`        | Turso sync SDK                     |            14.2 | 13.0 (was 16.0 unstripped) |
| `@flyck/spotlight` | AndroidX AppSearch (`libicing.so`) |             3.4 |                     system |
| `nitro-mmkv`       | MMKV                               |            0.35 |          in the executable |

hello-world links none of them. `scripts/minimal-app-check.ts` already fails the build when a minimal
app pulls a feature's native module; the hello-world APK confirms it: no `libturso`, `libicing` or
`libmmkv`.

## Changes

1. **arm64-only Android releases** (`flyck release android`, default `--abis arm64-v8a`). Nitro UI's
   runtime defaults to `arm64-v8a,x86_64`, and AAR dependencies (Cronet, Turso, MMKV, AppSearch)
   ship x86_64 too. The release init script now passes the list to the runtime (`nitroUIAbis`) and sets
   the app module's `abiFilters`, so prebuilt libraries follow it. This halves the universal APK and
   the AAB upload. It doesn't change the Play download, which was already per ABI. x86_64 serves
   emulators on Intel hosts and a few Chromebooks: `--abis arm64-v8a,x86_64` keeps it.
2. **Slim runtime library** (on by default, `--no-slim-native` turns it off). The release includes a
   CMake file into the runtime's project (`CMAKE_PROJECT_INCLUDE`, then `cmake_language(DEFER)`) that
   adds, to the NitroUIRuntime target only, a version script exporting `JNI_OnLoad` alone, plus
   `--exclude-libs,ALL`, `--gc-sections` and `--icf=safe`. Every native method is registered from
   `JNI_OnLoad` (the library had no `Java_*` symbol), and no other library links against it, so hiding
   the rest is safe. The runtime drops from 24.7 to 14.8 MB on chat-bench and 20.3 to 12.6 MB on
   hello-world. The arm64 download drops 1.4 MB, less than the raw size: symbol names compress well.
   Nothing under `node_modules` is patched.
3. **Strip embedded iOS frameworks** (on by default, `--no-slim-native` turns it off). Xcode embeds
   SwiftPM binary frameworks with their symbol tables, and `COPY_PHASE_STRIP=YES` doesn't reach them
   (tested). `flyck release ios` runs `strip -x` on each framework in the archive: local symbols go,
   exported ones stay (Turso: 223 before and after). The signature it invalidates is applied again by
   `-exportArchive`.
4. **`flyck size`** and **`flyck release --report-size`** print the breakdown above for any `.apk`,
   `.aab`, `.ipa`, `.app` or `.xcarchive`.

Checked and already in place, so nothing changed:

- R8 (`isMinifyEnabled`) and resource shrinking are on in the create-flyck template and chat-bench.
- The JS ships as Hermes bytecode (`c61f bc03` magic) with no source map in the artifact. Source maps
  stay in `.nitro/` for `flyck sourcemaps upload`.
- Native libraries in the APK are already stripped; the AAB's `BUNDLE-METADATA` (debug symbols, R8
  mapping, 160 MB on chat-bench) stays with Play for crash reports and never reaches a device.
  `flyck size` lists it apart and leaves it out of the percentages.
- The iOS app executable is arm64 only, dead-stripped and stripped (`STRIP_STYLE = all`).
- Nitro UI's dev tools are compiled only into debug builds (`NITRO_UI_DEV_TOOLS`).
- hello-world has no fonts; chat-bench's images are 0.4 MB.

Verified after the changes: the slim chat-bench release signs in and shows the chat list on an
arm64 emulator (Android 17), hello-world renders its screen, and chat-bench's navigation harness
suite passes (16 of 16, `nitro-ui test --platform android`). The stripped iOS framework keeps the same exported symbols; the unsigned archive can't
run on the simulator, so it isn't launched here.

## What's left, and where

On iOS Flyck is already 0.6 MB lighter than React Native. On Android the gap (about 1.4 MB of download) is in Nitro UI, not in Flyck:

- **Cronet, 6.2 MB on Android (about 2.7 MB of download).** Nitro UI's `fetch` requires the
  app-packaged provider (`CronetProvider.PROVIDER_NAME_APP_PACKAGED`). Falling back to the Play
  Services provider, or to `HttpURLConnection` when an app doesn't need HTTP/3, would remove it. This
  needs a Nitro UI change.
- **Static Hermes framework code, 3.45 MB.** The framework bundle is compiled to C for start-up speed.
  An option to ship it as bytecode would trade start-up time for size.
- **Exported symbols on iOS.** iOS links everything into one executable, so there are no dynamic
  symbol tables to trim. `-Oz` for C++ and `-Osize` for Swift are the next things to measure.
- **create-flyck** writes the directory name into app.json's `name`. Nitro UI rejects hyphens, so
  `create-flyck hello-world` fails on install. It should write a PascalCase name.

## Reproduce

```sh
bunx flyck release android --unsigned --report-size       # .aab and the arm64 download (needs bundletool)
bunx flyck release android --unsigned --apk --report-size
bunx flyck release ios --unsigned --report-size
BUNDLETOOL_JAR=~/bundletool-all.jar bunx flyck size dist/release/android/App-1.0.0-2-unsigned.aab
bloaty -d compileunits .nitro/android/runtime-build/intermediates/cxx/RelWithDebInfo/*/obj/arm64-v8a/libNitroUIRuntime.so
```
