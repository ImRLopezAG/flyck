---
title: Native shared elements and exit completion
type: feat
date: 2026-12-14
---

# Native shared elements and exit completion

Extend #90 additively. Keep registry, Studio and optional packages independent.

1. Give Motion.View an optional sharedId and sensitive flag. Match a departing and arriving view within a commit, including replacement and present changes. Hold no global image cache. Suppress matching with assistive technology or reduced motion. Support explicit active state on retained navigation screens.
2. Bind Flyck to native views with Nitrogen. Capture before removal, measure the destination after layout, move the source image in window coordinates and fade into the live destination. Bound allocation, reject secure inputs and protected windows, and remove decorative overlays on interruption, detach, background or timeout.
3. Observe real UIKit and Android timing and spring completion through the patched renderer. Ignore stale callbacks and preserve deadline behavior on older hosts.
4. Verify matching, privacy, interruption, completion and compatibility with focused motion tests, binding inspection and changed-file checks. Document supported lifecycle, limits and device checks deferred to main. Add a flyck changeset.

Review risk is ordering across renderer commits. Avoid retaining source views for delayed capture. Never transmit pixels to JavaScript.
