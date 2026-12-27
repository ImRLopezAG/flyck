# @flyck/style

## 0.0.1-alpha.1

### Patch Changes

- 82c43f1: The Styles panel can pick an element on the device. "Pick on device" makes the app wait for one tap, which the app does not receive; the panel then selects the innermost styled view under it and shows that view's window frame, native class, visibility and accessibility (element, role, a label and hint cut to 80 characters, nothing for secure text entry), plus the frontmost native view when it is not the styled one. Picking is opt-in and one-shot: nothing native is loaded or captured until the first pick, and cancelling, a reload or closing the connection removes the capture. flyck adds the development-only `ViewInspector` native module on iOS and Android, and `@flyck/style` reports each styled view's native view to inspectors so a tap can be matched to it. Apps need a native rebuild to pick; without it the panel says so.
- 9d5c776: `color-mix()` with two 0% weights, or a weight below 0% or above 100%, is now invalid as CSS Color 5 says, so the colour is not applied instead of resolving to transparent or an extrapolated colour.
- d665d29: Logical spacing classes (`ms-*`, `me-*`, `ps-*`, `pe-*`, including `ms-auto`) now map to native props, `!important` declarations take precedence, a later `transition` shorthand sets the duration, and `space-*`/`divide-*` warn instead of vanishing. Transition keys missing at mount now animate, root variables set at runtime reach every dynamic view, static classes merge with a spread's `layout` and `style`, and Styled keeps its ref, description and published variables stable. Tailwind watch rebuilds no longer recompile and rescan the whole app.
- accad55: The Tailwind stylesheet of `@flyck/style/plugin/tailwind` now defaults to `global.css` in flyck's routes folder (`src/routes/global.css`, or `src/app/global.css` with `routesDirectory: "app"`), beside the routes it styles. An app whose stylesheet is still at `src/global.css` keeps working: the plugin falls back to it when the routes folder has none. An explicit `css` option is unchanged.
- fe052e5: Classes reading a runtime root variable (a `--color-theme-*` one, which the app theme sets, or one listed in the new `runtimeVariables` plugin option) now compile as dynamic, so `setRootVariables` updates them even when the variable is unconditional on `:root`. Other root variables, including Tailwind's palette colours, stay constants; in development, setting one with `setRootVariables` warns once.
- b423a73: Correct unusual class names, CSS clamp bounds, variable fallbacks and cycles, escaped quotes, and changing group names. Run overdue frame tasks promptly, preserve app components' platform props when they shadow UI imports, and reject malformed ThumbHash placeholders immediately.

  Preserve prototype-named classes in generated bundles and keep cyclic custom properties invalid when inherited. Respect named class expressions, TypeScript enums, and namespace scopes when stripping platform props.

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
- Updated dependencies [db821eb]
- Updated dependencies [e7c29a4]
- Updated dependencies [ab720d2]
- Updated dependencies [20bd523]
  - flyck@0.0.1-alpha.1

## 0.0.1-alpha.0

### Patch Changes

- Updated dependencies
  - flyck@0.0.1-alpha.0
