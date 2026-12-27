# @flyck/ui

## 0.0.1-alpha.1

### Patch Changes

- 50e5843: Add controlled adaptive navigation for tablet and compact windows, fold-aware pane layouts, and native input regions for text drag and drop, keyboard shortcuts and pointer hover on iOS and Android.
- a981d1a: Preserve callback receivers, share the clipboard listener across mounted readers, and isolate widget and feature flag subscriber errors. Distinguish absent drawer parameters from literal strings and validate release names before generating artifacts.
- a981d1a: Reuse unchanged iOS cell bindings, avoid unnecessary size scans in lists and combine bursts of inspector snapshots while preserving individual events.

  Lists without scroll consumers skip native scroll event delivery. Lists that track visible items reuse the last range while the data and visible indices stay the same. Percentage thresholds still update on every scroll.

- 70cc46b: The `List`'s debug warning about slow row binds is accurate now. It uses the display's frame budget at its current refresh rate (16.7 ms at 60 Hz, read from the native list), not a fixed 120 Hz one. It ignores binds that created a row's native views, the first of each row type included. It warns only when 5 of a type's last 20 binds ran over budget, and the message says exactly that. A new `onBind` prop reports each bind's duration and whether it created native views, for profiling in release builds.
- 554838f: The `@flyck/list` build check no longer fails development builds of apps that use `@flyck/ui` without `@flyck/list`. Development bundles keep every export for hot reload, so the check can't tell whether `List` renders there; `List` itself still throws in development when it renders without the package.
- 6c6a0db: The `@flyck/list` build check no longer fails apps that import other `@flyck/ui` components. It looked at whether any of the List module's code stayed in the bundle, and its top-level setup always does; it now fails only when `List` or `SectionList` itself is kept.
- 1448568: A build whose bundle renders `List` or `SectionList` now fails when the app lacks `@flyck/list`, with the fix (`bunx flyck add list`). In development, a native build without it throws instead of warning, so a list can no longer quietly fall back to Nitro UI's view.
- 940b277: `List`'s native view moved from `@flyck/ui` to a new package, `@flyck/list`, so apps that never render a list stop shipping it (about 200 KiB of native code on each platform; 62 KiB of Android download and 83 KiB zipped on iOS for hello-world). `List` is still imported from `@flyck/ui`. Apps that render a `List` add the package with `bunx flyck add list`. Without it, `List` renders on Nitro UI's `ListView`, without flyck's list fixes or `scrollToOffset`, and warns once in development.
- 70cc46b: On iOS, `List` prepares a cell ahead for each row type in the data that has none yet. While the list is idle, it renders the nearest offscreen row of that type into a spare cell, which the type's first cell takes over. The first photo in a chat of text no longer pays its row type's first-use cost (6–10 ms in a Release build) inside the frame that shows it. `prewarmRowsPerType` sets how many cells (default 1, at most 4); 0 turns it off. Android ignores it, since a type's first bind costs no more there than any other.
- b423a73: Correct unusual class names, CSS clamp bounds, variable fallbacks and cycles, escaped quotes, and changing group names. Run overdue frame tasks promptly, preserve app components' platform props when they shadow UI imports, and reject malformed ThumbHash placeholders immediately.

  Preserve prototype-named classes in generated bundles and keep cyclic custom properties invalid when inherited. Respect named class expressions, TypeScript enums, and namespace scopes when stripping platform props.

- db821eb: Each toast now records the router it was raised from. The new `useToast()` hook ties toasts to the calling component's router (`toast` keeps using the latest one), a tap navigates that toast's router instead of the newest window, and `ToastStack` takes a `router` prop to show only one window's toasts.
- 41e8350: On Android, `SegmentedControl` and `SplitButtonLayout` no longer lay out again on every frame once they are on screen. Their Material button group was measured again after each layout, and a button group's measure resets its buttons' layout params, which requested another layout (Android 13 logged "requestLayout() improperly called by MaterialButtonToggleGroup … during second layout pass" about 30 times a second).
- e981b71: A `ref` on a SegmentedControl or Pager reaches the native view again.
- d665d29: Controls pick their `ios` or `android` options by the running platform, so options passed through a wrapper no longer leak across platforms. TextField, SegmentedControl and Pager return to their controlled value when the app rejects a change. Pull-to-refresh no longer spins forever when `refreshing` stays false, and keeps the ScrollView's layout. SwipeActions and ContextMenu pass the app's ref through, LoadingIndicator shows Material's loading indicator on Android, and controls keep their callbacks stable across renders.
- 307ba4c: `DatePicker` passes no limit as undefined instead of NaN, so an unchanged picker no longer re-sends its limits on every render.
- d39164e: `Badge` (with `Badged`, alias `BadgedBox`), `Card` (alias `GroupBox`), `Chip` and `Overlay` now import from `@flyck/ui` and render on both platforms. On iOS a badge is a red capsule, a card is a GroupBox (a titled container inset by 16) and a chip is a small bordered button; Android keeps the Material badge, card and chip. Android-only details such as a card's `variant` or a chip's `radius` go under `android={{ ... }}`. `@flyck/ui/android` still exports `Badge`, `BadgedBox`, `Card` and `Chip` with their old props, and `@flyck/ui/ios` still exports `Overlay`.
- 63da491: `ButtonGroup` (alias `ControlGroup`), `ToggleButton` and `Collapsible` (alias `DisclosureGroup`) now import from `@flyck/ui` and render on both platforms. A button group is ControlGroup's rounded platter on iOS and Material 3's standard button group (a row 8dp apart) on Android. A toggle button is SwiftUI's button-style `Toggle` on iOS (plain while off, tinted while on) and a checkable MaterialButton on Android. A collapsible is a disclosure group on iOS and an expandable row with an expand icon on Android. `@flyck/ui/ios` still exports `ControlGroup` and `DisclosureGroup`, and `@flyck/ui/android` still exports `ToggleButton`, now as the shared components.
- 28c6c4d: `Carousel` now imports from `@flyck/ui` and renders on both platforms: a SwiftUI ScrollView of coloured tiles that snaps to them on iOS (iOS 17 and later; it scrolls freely on iOS 16), and Material's carousel on Android. An item's `icon` takes an SF Symbol on iOS and a drawable on Android, or one per platform. Material's `strategy` goes under `android={{ ... }}`. `@flyck/ui/android` still exports `Carousel` with `strategy` at the top level.
- a855aa1: `Checkbox` and the new `RadioGroup` import from `@flyck/ui` and render on both platforms. iOS has no checkbox, so a labelled `Checkbox` is a grouped-list row with a checkmark while checked (as multiple-choice lists in Settings are) and an unlabelled one is a completion circle, as in Reminders; Android keeps the MaterialCheckBox. `RadioGroup` is an inline picker on iOS (a section with a checkmark on the chosen row) and a column of MaterialRadioButtons on Android. `@flyck/ui/android` still exports `Checkbox`, now the shared component, and `RadioButton`.
- Updated dependencies [bc4f34f]
- Updated dependencies [c1ed34a]
- Updated dependencies [9750882]
- Updated dependencies [421ac2d]
- Updated dependencies [a981d1a]
- Updated dependencies [fcf07d1]
- Updated dependencies [fd53a59]
- Updated dependencies [9a5f0bc]
- Updated dependencies [82c43f1]
- Updated dependencies [8205d83]
- Updated dependencies [0bb88f4]
- Updated dependencies [279b1fb]
- Updated dependencies [cc30e0e]
- Updated dependencies [8ae65e6]
- Updated dependencies [8fe78ad]
- Updated dependencies [e0c2269]
- Updated dependencies [a981d1a]
- Updated dependencies [93c021f]
- Updated dependencies [d3faf06]
- Updated dependencies [27bb1f4]
- Updated dependencies [fca3ae1]
- Updated dependencies [f5ef71d]
- Updated dependencies [19a5b1e]
- Updated dependencies [f9abbd7]
- Updated dependencies [73d079d]
- Updated dependencies [ea1ddc4]
- Updated dependencies [ccb84fe]
- Updated dependencies [16c8317]
- Updated dependencies [0bd5c4e]
- Updated dependencies [40aa498]
- Updated dependencies [c30a58f]
- Updated dependencies [a981d1a]
- Updated dependencies [8f5242d]
- Updated dependencies [e6c2c64]
- Updated dependencies [cd72b0c]
- Updated dependencies [c03b5b8]
- Updated dependencies [2ec6af8]
- Updated dependencies [c3d7879]
- Updated dependencies [84b9c2a]
- Updated dependencies [8b4d3c1]
- Updated dependencies [0e4bdd4]
- Updated dependencies [ce8fee0]
- Updated dependencies [14e5d2d]
- Updated dependencies [71980e6]
- Updated dependencies [4984930]
- Updated dependencies [9d5c776]
- Updated dependencies [d665d29]
- Updated dependencies [accad55]
- Updated dependencies [fe052e5]
- Updated dependencies [b423a73]
- Updated dependencies [db821eb]
- Updated dependencies [e7c29a4]
- Updated dependencies [ab720d2]
- Updated dependencies [20bd523]
  - flyck@0.0.1-alpha.1
  - @flyck/style@0.0.1-alpha.1

## 0.0.1-alpha.0

### Patch Changes

- Updated dependencies
  - flyck@0.0.1-alpha.0
  - @flyck/style@0.0.1-alpha.0
