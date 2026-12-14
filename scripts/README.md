# Release checks

Build the workspace before packing:

```sh
bun install --frozen-lockfile
bun run build
bun run generate:examples
bun run typecheck
bun run test --concurrency=4
bun run lint
bun run format:check
bun run --cwd packages/telemetry test:native
bun run --cwd apps/docs build
bun run pack:all
bun run check:consumer
bun run check:stock-turso
bun run check:versions
```

`pack:all` writes the 25 publishable tarballs and `manifest.json` to `dist/packs`.
It packs with Bun, replaces workspace ranges in dependencies, peers and optional
dependencies with the shared version, removes development dependencies from the
tarball, and verifies the final archive. Workspace manifests remain untouched.
The packed `flyck` depends on `@flyck/ui` and `@flyck/style`; the source manifest
does not, keeping the build graph acyclic. The starter also lists them directly
because Nitro UI discovers native modules from the app's direct dependencies.

`check:consumer` needs pnpm. It installs all tarballs into a temporary consumer
with isolated linking and hoisting disabled, then checks every public entry with
TypeScript's bundler resolution. It installs the packages' optional peers too, then
runs a second pass with `skipLibCheck: false` that fails on any error in a published
`flyck` or `@flyck/*` declaration, or in the consumer's own file. Errors inside
third-party declarations are left out of that pass, because Flyck doesn't control them.
It removes the consumer afterwards.

`check:stock-turso` scaffolds a starter app with the packed `@flyck/db` and stock
`@tursodatabase/sync-react-native` 0.8.4 from npm, with no patches, and fails if the
installed SDK has the workspace patch's `setHttpImpl`. It type-checks and bundles, for iOS
and Android, an app that opens a local database. Pass `--platform ios,android` (with
`--lock` and `--device`, as for the minimal app) to build it too; it builds nothing by
default.

`check:versions` versions a disposable copy of the manifests with one changeset
for UI, verifies that every publishable package gets the same alpha version,
and deletes that copy. The real versions and prerelease state never change.

Run the minimal app on macOS with Xcode, Java 17 and the Android SDK/NDK installed:

```sh
df -h /System/Volumes/Data
bun run check:minimal \
  --device C63C6AE2-4BA7-4316-B5CF-073E7B0FAFBD \
  --lock /tmp/nr-scratch/native-build-lock.sh
```

Keep at least 15 GiB free. `--device` is only the iOS build destination; both
platforms use `--build-only`, without installing or launching an app. The lock
serializes native builds with other workers. CI runs it on code pull requests, pushes to main and manual runs, with `--platform ios` or
`--platform android` on separate macOS runners. The check creates an app using
the packed starter, installs the packed core/UI/style on stock Nitro UI from npm,
checks its lockfile and installed native modules, runs setup, bundles each
platform's JavaScript with `nitro-ui bundle` (the starter has no `src/index.tsx`,
so this proves flyck serves the entry from `src/router.ts`), runs prepare, builds
both platforms, then deletes the temporary app including `.nitro` on success or
failure. It never copies the demo app's patches. `--bundle-only` stops after the
JavaScript bundles, with no Xcode or Android toolchain.

The cross-package test imports all packages together and checks route-option
and root-option types. A separate compiler run checks declaration-merging errors
with library checking enabled, so `skipLibCheck` cannot hide a conflicting option
or generic header. Unrelated upstream DOM/native declaration errors remain under
the ordinary typecheck's `skipLibCheck` policy. Conflicting fixture packages prove
that the compiler rejects different types for the same route option.

Publishing remains disabled: the manual release workflow has an unconditional
failing prerequisite. Enabling trusted publishing and the first alpha requires
explicit authorization. No npm token is used by the workflow.

The database package still needs a publication fix: stock Turso 0.8.4 does not
export `setHttpImpl`. The packed database native bridge imports that name, so
opening a database can fail while linking that module, even for a local database,
before sync starts. The workspace patch supplies it; packed packages ship no
patch. Capability gating or a development warning needs a separate change.

## Studio motion validation

Run the focused source checks from the repository root. These work without building packages, generating routes or preparing a native app. The two tracked Nitrogen declarations match the module's runtime exports. The classes and their members are declared in the spec.

```sh
bun install --frozen-lockfile --ignore-scripts
bunx tsc -p packages/examples/chat-bench/tsconfig.studio.json
bunx tsc -p registry --noEmit
bunx tsc -p tsconfig.json
bunx vp test run scripts/{native-motion,native-visual,perf}.test.ts --typecheck.enabled=false
(cd packages/flyck && bunx vp test run src/native/events.test.ts src/motion/motion.test.tsx --typecheck.enabled=false)
bun test --isolate registry/tests/{overlay,controls,interactions}.test.jsx packages/examples/chat-bench/test/experience-{chat,form,native}.test.ts
```

### Capture only on main

The capture command checks the local branch before invoking Nitro's Debug build and test runner. Use a prepared chat-bench workspace on main with the normal native dependencies and generated bindings. Use the same portrait iOS simulator and Android emulator across revisions, with comparable logical sizes, fixed refresh, light appearance, default font scale, locale and OS. Record those settings and the main commit alongside each run. Forward Android's port 9878 as for native-visual. Run one command at a time.

```sh
out=native-visual/baseline
adb -s "$ANDROID_SERIAL" reverse tcp:9878 tcp:9878
# Turn Reduce Motion off and set Android animator duration scale to 1x.
bun scripts/native-motion.ts capture ios "$IOS_UDID" standard "$out"
bun scripts/native-motion.ts capture android "$ANDROID_SERIAL" standard "$out"
# Turn Reduce Motion on and set Android animator duration scale to zero.
bun scripts/native-motion.ts capture ios "$IOS_UDID" reduced "$out"
bun scripts/native-motion.ts capture android "$ANDROID_SERIAL" reduced "$out"
```

Wait for each terminal prompt. Activate **Stream replies** once, then **Start stream** when prompted, within 30 seconds each. Keep the screen unobstructed. The runner temporarily copies the registry switch, button and StyleX layout into the app as a consumer would. Studio supplies ChatSession, inline Markdown parsing and native RichText measurement and rendering. The first tap reverses a 200 ms reply exit after 40 ms. An interrupted exit must never complete. Reduced motion must complete immediately and only once. Both modes must settle with the switch on. The second tap starts three runs of 120 chunks at 35 ms spacing, with 16 switch updates per run. The visible reply keeps the last 200 characters. Each run must commit at least 60 visible text updates to allow batching while detecting a stalled render.

Inspect the first baseline before accepting it. Check switch position, thumb, button corners, legibility and clipping on both platforms. Repeat on a later main revision with a fresh output directory, e.g. `out=native-visual/candidate`. Existing capture directories are rejected. Keep both sets of PNGs and raw display windows.

```sh
bun scripts/native-motion.ts compare native-visual/baseline native-visual/candidate
```

The comparison requires both modes on both platforms. Settled pixels must match the corresponding platform baseline exactly outside the top 8% and bottom 10% system regions. At least 50 pixels must change around the upper left between off and on. Their centroid must agree across platforms within five percentage points per axis. This checks alignment while allowing platform-specific text rendering. Inspect intentional differences before replacing a baseline.

Each run needs at least three native display callback windows. The report compares interval-weighted mean milliseconds, fraction of intervals exceeding 1.5 refresh periods, and worst interval milliseconds. A median increase above the larger of 5% or twice the baseline median absolute deviation fails, as in the list benchmark. Missing evidence and device or refresh changes also fail. Debug display callbacks measure main-thread cadence. GPU presentation, release performance, full transcript scrolling and the remaining registry controls need separate profiling.

### Accessibility pass

The fixture checks the system reduced motion value and Flyck audit issues. The audit covers registered controls only. Repeat separately with VoiceOver or TalkBack where available, using Accessibility Inspector on a simulator without VoiceOver. Verify focus order, the Stream replies label and checked state after activation, the Start stream button role, focus stability while text changes, and touch bounds of at least 44 pt on iOS or 48 dp on Android. Repeat with large text. Record any failures and keep focus outlines and enlarged text out of the pixel baseline. Speech, focus traversal and intermediate animation frames require human inspection.
