# @flyck/telemetry

Consent-controlled routing telemetry, native Sentry crash reporting and PostHog analytics.

Run `flyck add telemetry`, then explicitly add `@flyck/telemetry/plugin` to `bundler.plugins` in app.json. Native Sentry options belong to that entry. Run `flyck setup` after changing it. The iOS launch subscriber has early priority; Android starts through a provider before JavaScript. Consent defaults to off. The saved choice applies on later launches; revocation gates transport and deletes saved native reports.

Import `telemetry` from `@flyck/telemetry`, `sentry` from `@flyck/telemetry/sentry` and `posthog` from `@flyck/telemetry/posthog`. Harnesses that bypass the app entry import `@flyck/telemetry/register`.

Requires Nitro UI 0.4.0 or later. Release Hermes sourcemap retention also needs the demo workspace's `nitro-ui-bundler` retention patch until that change is upstream. Enable `sourceMaps` on the plugin and run `flyck sourcemaps upload --release NAME --bundle FILE` with the release and distribution used by the adapters. Upload consumes sidecar maps outside the app bundle; do not copy them into app resources.

Run `bun run test` for JavaScript tests. Run `bun run test:native` on macOS with Swift and either `kotlinc` on PATH or `KOTLIN_COMPILER_CLASSPATH` containing the Kotlin compiler, runtime and supporting jars. The native consent checks isolate preferences and caches and need no device. On Linux, run `bash test/native/telemetry-consent-android.sh` with that Kotlin toolchain.
