---
title: Location in device harness tests needs regenerated usage strings, location-always on iOS, and test providers on Android
date: 2026-12-12
category: developer-experience
module: packages/examples/chat-bench (scripts/grant-permissions.ts, ios/NitroUI/Info.plist)
problem_type: developer_experience
component: testing_framework
severity: medium
applies_when:
  - "A chat-bench harness reads a permission that app.json declares but the app reports `undetermined`"
  - "A location harness test times out on the iOS simulator or the Android emulator"
tags: [harness, location, permissions, simulator, emulator, info-plist]
---

# Location in harness tests: usage strings, iOS grants, Android test providers

## Context

The `@flyck/device/location` harness (`__tests__/lab/location.harness.tsx`) failed on both platforms although the grant script reported success. Four separate causes stacked.

1. **chat-bench's checked-in native files were stale.** `app.json` declared camera, photos, contacts and location usage strings in `@flyck/permissions/plugin`, but `ios/NitroUI/Info.plist` and `AndroidManifest.xml` had only the microphone. Without `NSLocationWhenInUseUsageDescription`, iOS reports location as not determined whatever the simulator grants. `bunx flyck setup` regenerates them.
2. **`simctl privacy grant location` reports success and does not stick** on the iOS 27 simulator. `location-always` does, and it also counts as while-in-use access.
3. **Location grants are not in TCC.db.** They live in the simulator's `data/Library/Caches/locationd/clients.plist` (an `Authorization` value per bundle). That plist holds binary data, so `plutil -convert json` fails on it; read `plutil -p` output instead.
4. **The Android emulator drops `adb emu geo fix`** sent while no app listens, and a later `getCurrentLocation` then waits for a fix that never comes. Test location providers (`adb shell cmd location providers add-test-provider gps|fused|network`, then `set-test-provider-location`, after `appops set com.android.shell android:mock_location allow`) do work; refresh the position every second and remove the providers afterwards.

## Guidance

- After changing permission options in an example's `app.json`, run `bunx flyck setup` in that example and commit the native files it writes.
- When a permission reads `undetermined` on the iOS simulator, check the built app's Info.plist for the usage string before suspecting the grant.
- On iOS grant `location-always`, and verify it with the `clients.plist` entry, not TCC.db.
- On Android use test location providers, not `emu geo fix`.
- Only one chat-bench test run can own the harness servers' ports at a time (8097 and others). A run started while another session's run is live reuses that run's grant server, which visits only its own devices, so the grants silently don't happen. Wait for the port, and set `FLYCK_GRANT_DEVICES` to keep the grant script to your own simulator and emulator.

## Why This Matters

Each cause looks like a bug in the location module. Together they cost several debugging rounds: the grant script logged "granted" every time while the app read `undetermined`.
