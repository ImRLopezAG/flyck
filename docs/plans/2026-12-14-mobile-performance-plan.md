---
title: Mobile diagnostics and release benchmarks
type: feat
date: 2026-12-14
---

# Mobile diagnostics and release benchmarks

The diagnostics row in the [alpha rollout](../alpha-framework-rollout.md) requires enough evidence to investigate startup and responsiveness and to compare equivalent release workloads.

## U1. Attribute startup and scheduling delays

Extend the development stream in packages/flyck and the iOS and Android probes in packages/telemetry. Time actual package initialization boundaries automatically and preserve early cold-start evidence within a fixed bound. Use independent native and JS scheduling observations so delayed JS delivery alone cannot implicate native work. Report what was observed, including attribution limits. Use closed labels, avoid vendor delivery and remove recurring work with the last subscriber. Check startup ordering, disabled behavior, bounds, classification and cleanup with focused tests and inspect both platform paths.

## U2. Compare physical releases

Build on scripts/perf.ts and the existing list benchmark format. Keep existing fixture comparisons working. Require physical release provenance and matching workload, OS, device, renderer and refresh rate. Keep 60 and 120 Hz results separate. Reject noisy or missing evidence explicitly. Test historical input, unequal environments, noise, regressions and valid comparisons using file fixtures.

## U3. Verify and publish

Review both changes together, document how to collect and interpret evidence, and add a changeset. Run changed-code checks only. Record outstanding iOS and Android build, lifecycle, attribution and physical refresh-rate probes in the PR. No device evidence is available here. Leave panel and CI changes to their owners.

## Device verification still required

Run the following checks separately on iOS and Android. Record the app revision, OS version, device model, renderer, observed refresh rate and power or thermal restrictions with each trace.

| Probe | What to check |
| --- | --- |
| Cold launch | Terminate the process before opening the app. Attach after first draw and compare the replayed marks with the platform startup trace. Confirm a warm foreground transition does not repeat initialization. |
| JS delay | Hold the JS thread during a known operation while the UI thread stays responsive. Check the JS indication against the trace. |
| Native delay | Occupy the UI thread while JS remains responsive. Compare reported delays with Instruments or Perfetto. Inspect thread states before attributing a delay to a lock, CPU scheduling or application work. |
| Lifecycle | Detach the observer, background and resume the app, then reattach. Check for abandoned callbacks, duplicate streams and false stalls during suspension. |
| Release | Verify that profiling is inactive. Compare the same workload on both revisions at each supported refresh rate. Record unsupported modes as gaps. |
