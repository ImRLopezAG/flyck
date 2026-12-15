---
title: Preserve app state during development and verify upgrades and native layouts
type: feat
status: active
date: 2026-12-14
---

# Flyck alpha developer workflow

Scope follows the alpha integration checks at 69074168. Keep release versions and PR triggers unchanged.

- U1. Trace the development reload entry point. Retain live component state and navigation on compatible edits. Invalidate on incompatible or unknown changes. Avoid stack internals and route generation. Test both paths and release isolation.
- U2. Extend the CLI with deterministic framework version migration previews, explicit guarded writes and rollback. Reuse dependency checks in doctor. Test dry runs, mismatches, rollback and refusal to overwrite user edits in temporary projects.
- U3. Extend the existing chat-bench native layout oracle with reviewed, named viewport baselines for two sizes per OS. Select profiles explicitly in main-only CI. Fail closed for missing or invalid references. Isolate actual, expected and difference artifacts by platform and profile. Test synthetic images and workflow wiring without running devices.
- U4. Review integration, add usage documentation and changesets, run scoped checks and open a PR to rollout/alpha-framework referencing #98. Native evidence and CI follow-up belong to integration.
