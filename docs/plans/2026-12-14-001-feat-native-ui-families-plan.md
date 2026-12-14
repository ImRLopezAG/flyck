---
title: Complete the Flyck native UI registry
type: feat
date: 2026-12-14
---

## Scope

Extend the New York registry from 16 to 59 UI families in phases 1–3 of the component map. Preserve the current entries and avoid changes to AI, native engines and examples. Use the existing host APIs. Assume touch-first presentations where desktop hover or keyboard APIs are unavailable and document differences.

## Implementation

1. Compose platform-backed inputs, feedback and selection controls with theme tokens, visible labels and controlled state.
2. Implement actions, disclosures and overlays using existing native menu and presentation hosts. Retain dismissal and accessible touch alternatives.
3. Add navigation, grouping, typography and layout components using shared engine layouts and scaled text.
4. Add bounded chart, static table, split panes and search tools. Keep accessible labels and stable keys.
5. Append both engine entries with their complete local import graphs. Keep the test inventory independent of future ai-* entries.

## Verification

Check both variants against starter imports, run registry type and interaction tests, then install pinned items with stock shadcn in disposable starters. Review API limitations and document manual device checks. Defer builds and simulators until main.
