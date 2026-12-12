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
serializes native builds with other workers. CI runs it on pushes to main and on manual runs (never on pull requests), with `--platform ios` or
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
