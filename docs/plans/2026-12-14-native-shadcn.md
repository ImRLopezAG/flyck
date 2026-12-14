---
title: Editable New York controls for Flyck
type: feat
status: active
date: 2026-12-14
---
## Scope and decisions
Preserve Flyck system controls and sibling examples. Ship app-owned TSX with local imports through the root GitHub registry. Keep one behavior implementation with interchangeable Tailwind and StyleX layout primitives. Default to neutral and the system scheme. Use native units and scalable system fonts. The source of visual dimensions is the official New York registry. Platform controls retain OS behavior where styling is constrained.
## Implementation
1. Build tokens, layout adapters, accessible controls, Card slots and field group using Nitro and Flyck. Verify state transitions and reference metrics.
2. Compose overlays, selection and notifications with controlled state, safe insets and native dismissal. Exercise callbacks and cleanup.
3. Add date arithmetic, responsive navigation and virtualized data rows. Check month boundaries and compact layout.
4. Publish explicit file targets and dependency closures per engine. Exercise stock CLI in disposable apps, type-check installed source and compare deterministic fixture definitions against pinned references. Document provenance, upgrade steps and native capture gaps.
## Release
Only changed-code checks here. Builds, device captures and assistive technology verification belong on main. Fetch the parent again before opening a stacked PR against feature/native-experiences.
