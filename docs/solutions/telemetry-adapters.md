# Telemetry adapters and release artifacts

Configure JS adapters on the root route's `telemetry` option. Import `sentry` from
`@flyck/telemetry/sentry` and `posthog` from `@flyck/telemetry/posthog`.
Sentry requires a release identifier; its optional `dist` must match the upload for that platform/build; PostHog requires a project API key and a
persisted anonymous installation `distinctId`. JS events use the existing
consent-gated MMKV queue. Native crash collection starts before JavaScript and
cannot use a consent decision made after bundle load: ship the native plugin
only when the app has the necessary consent for that collection.

For native crash collection, add this standalone entry in `app.json`'s
`bundler.plugins` and run `flyck setup`:

```json
[
  "@flyck/telemetry/plugin",
  {
    "native": { "sentry": { "dsn": { "env": "SENTRY_DSN" }, "release": "my-app@1" } },
    "posthog": true
  }
]
```

`posthog: true` declares the adapter's data types during setup; configure its JS
adapter on the root route as well. Setup pins sentry-cocoa 8.55.0 (Sentry-Dynamic)
and sentry-android 7.22.6, starts the SDK before bundle loading in the router base
classes (plus an Android initializer for headless launches), merges the privacy manifest, and prints the Android Data safety review
items. Review custom properties and identity use against the app's declarations.
The generated iOS app uses a synchronized source group that includes the privacy
manifest; custom Xcode layouts must include it in their app target.

Sentry envelopes use `@sentry/core` serialization and the native SDK's durable
transport. JS creates no second SDK/session. Native and JS breadcrumbs go through
the same native SDK. The optional reflection bridge uses pinned hybrid SDK APIs
(`SentrySDKInternal`/`SentrySerialization` on Cocoa); SDK upgrades must verify those
selectors and Android serializer methods.

## Source map and native symbol finding

Nitro UI 0.4.0's release pipeline used Hermes `-g0` and emitted no bytecode map,
so Flyck carried a `nitro-ui-bundler` patch that kept `<bundle>.js`,
`<bundle>.js.map` and `<bundle>.hbc.map`, and the uploader composed the two maps.
Nitro UI 0.5.0 ships Release source maps (#1227), and the patch is gone. Every
Release build now writes one map per bytecode file, already composed from bytecode
offsets to the original sources with their content included: `main.hbc.map` in
Xcode's `DERIVED_FILE_DIR` on iOS, and
`.nitro/android/runtime-build/generated/nitroUI/sourcemaps/<variant>/main.hbc.map`
on Android. The plugin's `sourceMaps` option is deprecated and does nothing. The
uploader stages, under the bundle's filename, an artifact that only points at the
map, and invokes `sentry-cli`:

```sh
flyck sourcemaps upload --release my-app@1 --dist ios-1 --bundle path/main.hbc \
  --map "$DERIVED_FILE_DIR/main.hbc.map" \
  --dsym path/App.app.dSYM --symbols path/unstripped-libraries
```

Each `--bundle` takes the next `--map`; without `--map` the uploader reads
`FILE.map`. Install and authenticate `sentry-cli` separately. Upload staging aligns the mapping reference and map filename with the bundle, explicitly includes its extension, and disables rewriting to preserve bytecode coordinates. Use the same release in native
configuration and the JS adapter. Native-only symbol upload is supported without
`--bundle`. Native loaders name stack frames with installed file paths. The adapter normalizes these to `app:///` plus the bundle filename, matching upload staging. Both platforms can use the same bundle filename: set a distinct `dist` in each JS adapter configuration and invoke the uploader separately with the matching `--dist` for each platform.

Static-Hermes currently reconstructs factories as strings without their original
maps, so original JS source maps for that path remain unavailable. React and the
renderer are emitted into `NitroUIFramework.c`: iOS compiles it into the app target
and archive dSYMs (`dwarf-with-dsym`); Android links it into `NitroUIRuntime`, whose
unstripped `.so` files provide native symbols. Preserve the release's matching
archive and unstripped libraries before stripping or cleanup.

## Verification limits

Adapter integration tests use local HTTP endpoints, including rejected requests
and consent gating. No real Sentry/PostHog project is configured. The devtools
Telemetry panel receives the live consented process stream; each record appears
once even when multiple windows relay it. The displayed relay window identifies
the connection, not the originating navigation window.

Device acceptance remains: forced native crash before bundle load on both
platforms and next-launch upload with native symbolication; a symbolicated release
JS error after real artifact upload; PostHog screen and custom events; live panel
screen views and spans from each platform. No simulator, emulator or device run
was performed for these units.
