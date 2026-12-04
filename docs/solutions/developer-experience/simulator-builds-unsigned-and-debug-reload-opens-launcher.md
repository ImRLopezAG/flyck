---
title: nitro-ui simulator builds carry no entitlements, and a Debug reloadRuntime opens the dev launcher
date: 2026-12-04
category: developer-experience
module: sync-lab, nitro-router/activity, devtools relaunch
problem_type: developer_experience
component: development_workflow
severity: medium
applies_when:
  - "A widget reads nothing the app wrote with setWidgetData on the iOS simulator"
  - "A devtools relaunch or kill-and-restore leaves the app on the Dev Servers screen"
tags: [nitro-ui, simulator, entitlements, app-group, reload, devtools]
---

# Simulator builds carry no entitlements; a Debug reload opens the launcher

## Context

Two behaviours of the Nitro UI 0.3.0 tooling looked like nitro-router bugs while building widgets and the devtools relaunch command.

1. `nitro-ui ios` builds for the simulator with `CODE_SIGNING_ALLOWED=NO`. The app and any app extension are not signed, so no entitlements are embedded. An App Group in `NitroUI.entitlements` and the widget extension's entitlements has no effect: `UserDefaults(suiteName:)` gives each process its own storage, and the widget shows nothing the app wrote. Live Activities need no entitlement and work.
2. `Application.reloadRuntime()` in a Debug build goes through the dev loader, which shows the Dev Servers launcher and waits for a tap on a server before running JavaScript again. Release builds reload directly. The dev server's own reload (the `r` key) skips the launcher, but it has no HTTP endpoint the app or a plugin can call.

## Guidance

- Verify App Group data sharing with a signed build: Xcode with a team, or a device. On the simulator, check that `setWidgetData` succeeds and that the widget renders, and treat the shared data path as unverified.
- Check a build's entitlements with `codesign -d --entitlements - --xml <App.app>`. An empty result on a simulator build means none were embedded.
- After a devtools relaunch in Debug, tap the dev server in the launcher. The launch URL and restore state the native stores prepared survive, because they live in native memory.

## Why This Matters

Both look like failures in nitro-router (App Group writes that never arrive, a relaunch that does nothing), and both cost a debugging round in part 5 before the cause was found in the tooling.
