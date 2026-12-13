---
"@flyck/ui": patch
---

`ButtonGroup` (alias `ControlGroup`), `ToggleButton` and `Collapsible` (alias `DisclosureGroup`) now import from `@flyck/ui` and render on both platforms. A button group is ControlGroup's rounded platter on iOS and Material 3's standard button group (a row 8dp apart) on Android. A toggle button is SwiftUI's button-style `Toggle` on iOS (plain while off, tinted while on) and a checkable MaterialButton on Android. A collapsible is a disclosure group on iOS and an expandable row with an expand icon on Android. `@flyck/ui/ios` still exports `ControlGroup` and `DisclosureGroup`, and `@flyck/ui/android` still exports `ToggleButton`, now as the shared components.
