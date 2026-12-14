---
title: Native motion for Flyck
status: active
type: feat
date: 2026-12-14
---

# Native motion for Flyck

Build on #88 and the shared editable registry. Keep native interaction, focus and system sheets in charge. Ship a separate flyck/motion entry without new runtime dependencies.

## U1. Renderer and presence

Use NitroUI 0.6 ViewRef setters inside animate and animateSpring. Compare primitive targets across renders, stop previous handles on replacement or unmount, and apply final state immediately for live reduced motion. Retain a single view through present=false until its exit deadline. The renderer lacks completion events, so specify time bounds and test interruptions, cancellation and re-entry with fake handles and timers. Support measured frame inversion and native color fills. Crossfade gradient layers. Exclude automatic navigation snapshots and Lottie without a native host.

## U2. Shared controls and examples

Integrate in registry/native to preserve both engines and self-contained CLI items. Keep recycled rows stable, preserve modal accessibility and exercise button, switch, feedback and overlay behavior. Migrate Studio entrance and streaming status boundaries without reacting to token updates. Check registry manifests, focused interactions and TypeScript against source.

## U3. Delivery

Record the coverage matrix, usage and native follow-up in documentation and add a changeset. Review the diff against the registry head. No builds, devices, CI watching or merging in this run.
