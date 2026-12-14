---
title: Android task lifetime and offline replay
date: 2026-12-14
type: feat
status: completed
---

# Android task lifetime and offline replay

## Scope and decisions

For #98, preserve live work where the Android runtime can stay alive and allow safe retries where it cannot. WorkManager alone cannot restore a JS closure. Offline writes already have IDs and a persisted Query queue. Keep those formats compatible. Assume one logical operation per key and at-least-once delivery with functioning storage and connectivity. Only a cooperating server can deduplicate a committed request after a lost response.

## Implementation and verification

- U1. Trace Activity teardown through the renderer patch and tasks FinishRegistry. Coordinate a bounded lifetime with completion, expiration and replacement Activity startup. Release observers and stale references on every exit. Add lifecycle tests and a runtime harness with observable completion and recovery criteria.
- U2. Expose foreground delivery in notifications/testing through existing route handling. Exercise focused decisions, fallback and cleanup.
- U3. Trace state/sync and db/outbox submission through persistence, restoration and acknowledgment. Preserve keys before dispatch, deduplicate matching retries without collapsing independent writes, and test interrupted acknowledgment, restart, conflicts and retained failures with real Query clients.
- U4. Review public exports, update docs and changeset, and run focused source and behavior checks. Record runtime gaps for the rollout owner. No native builds, devices or simulations.

## Rollout verification still needed

Run the Chat Bench Android recreation harness against the patched runtime. It changes the scheme twice inside one finish, waits for the native attachment callback each time and opens another finish. Separately finish the Activity during running work and verify a timer completes before reopening the app. Check a reload, worker cancellation, quota fallback, the pre-Android 12 notification and overlapping headless work. Confirm system banner presentation on device. These cases were outside the local checks.
