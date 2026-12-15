---
title: Adaptive navigation and hardware input in @flyck/ui
type: feat
date: 2026-12-14
---

## Scope and decisions

Keep navigation controlled by a stable destination key. Apps can bind public router state or local state. Preserve detail state across resize. Native views belong to UI. No router internals, registry, or changes to sibling native packages.

## Implementation and verification

1. Extend AdaptivePanes and add AdaptiveNavigation. Use window dimensions, safe areas, font scale and Android folding features. Show native sidebar or rail when space permits and compact navigation otherwise. Test resizing, hinge geometry, and selection continuity.
2. Add InputRegion for plain text drag/drop, scoped hardware shortcuts, and pointer hover on iOS and Android. Test prop updates, disabled callbacks and cleanup. Preserve ordinary child interactions.
3. Generate both Nitro contracts together, export components, demonstrate them in a controlled workspace, document limitations and add a minor changeset. Run scoped UI tests, type checking and inspect native bindings. Device verification of posture, native focus and cross-app drag is deferred to integration.
