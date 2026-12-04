# Turso for Nitro UI

Add `@nitro-router/turso` directly to an app that uses `nitro-router/db`, then run `bun install` and `nitro-ui prepare`. Apps without it do not discover or link this native module. The package's postinstall links the pinned upstream C++ host objects and prebuilt libraries into `vendor/`; it does not execute upstream scripts. Run `node node_modules/@nitro-router/turso/scripts/prepare-native.mjs` when installing with scripts disabled.

The port replaces the React Native installer with a generated Nitro C++ class and adapts the logger's CallInvoker to Nitro's runtime dispatcher. Relative database paths use Application Support on iOS and the application files directory on Android. Turso's existing fsReadFile/fsWriteFile implement the filesystem hook, including atomic writes. JavaScript imports the SDK's compiled Database implementation directly, bypassing its React Native entry point.

`await turso()` opens `{ path: "app.db" }`. It does not initialize networking. Supplying `url` explicitly selects the upstream sync engine; its IO processor uses Nitro Networking through the global fetch slot. Authentication callbacks are forwarded unchanged and are evaluated by upstream for each HTTP operation. No automatic push or pull is scheduled here.

## Sync semantics

The inspected npm 0.8.4 JavaScript and C++ sources delegate conflict resolution to the prebuilt Rust sync SDK. `push()` drives `pushChanges`; `pull()` waits for changes and then applies them. `pull()` returns whether changes were applied. The package does not specify the conflicting-row winner or SQL replay semantics. These remain unconfirmed; do not promise last-write-wins or field merging from this source inspection. No live Turso Cloud test was run.

The pinned upstream xcframework supports arm64 iOS devices and arm64 iOS
simulators. Intel/x86_64 iOS simulators are unavailable in this SDK artifact;
use `ARCHS=arm64 ONLY_ACTIVE_ARCH=YES` for a generic simulator build.
