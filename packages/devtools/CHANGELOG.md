# @flyck/devtools

## 0.0.1-alpha.1

### Patch Changes

- 421ac2d: Build tooling resolves modules the way TypeScript and Node do, and devtools and i18n keep what they promise.

  - tsconfig `paths` from a base config shared by two `extends` parents now apply through the later parent, as TypeScript reads them.
  - Development builds compile linked workspace packages from `src` for root shorthand and conditional exports, including array targets. Arrays and conditions follow Node's fallback order, and an `exports` field Node rejects as invalid is left to the bundler.
  - The `linking` option treats schemes and domains that differ only in case as one entry, keeping the first spelling.
  - App setup instructions consistently format `cd` commands on Windows and POSIX. They quote paths with spaces and handle names beginning with `-` on POSIX. On Windows, a folder name containing `%`, `!`, `$`, a backtick, square brackets or curly double quotes gets a plain instruction to open the folder instead of a command.
  - The devtools network panel hides URLs nested in the path, including plain `/proxy/https://…`, encoded `/proxy/https%3A%2F%2F…` and protocol-relative `/proxy///example.com/…`, and refuses to mock or replay them. Ordinary drive paths such as `/proxy/C:/report.pdf` stay eligible. The panel also withholds `mailto:`, `tel:`, `sms:`, `data:` and `javascript:` URIs in the path and private path names encoded more than once.
  - i18n extraction picks up route option functions written with quoted keys, such as `'screenOptions': ({ t }) => …`, and quoted `headerSearch` and `placeholder` keys.

- bca522c: Open the development inspector from a floating Flyck launcher on iOS and Android. Dock or hide the launcher, expand the inspector and switch tools without leaving the app. The browser Router panel combines routes, matches, history and outlets, and the Styles picker follows the selected window.
- 95894f0: Use browser DevTools in development to mock fetch responses, replay eligible GET requests, preview open SQLite tables and inspect accessibility findings with suggested fixes. Closing the last panel releases the temporary inspectors.
- 82c43f1: The Styles panel can pick an element on the device. "Pick on device" makes the app wait for one tap, which the app does not receive; the panel then selects the innermost styled view under it and shows that view's window frame, native class, visibility and accessibility (element, role, a label and hint cut to 80 characters, nothing for secure text entry), plus the frontmost native view when it is not the styled one. Picking is opt-in and one-shot: nothing native is loaded or captured until the first pick, and cancelling, a reload or closing the connection removes the capture. flyck adds the development-only `ViewInspector` native module on iOS and Android, and `@flyck/style` reports each styled view's native view to inspectors so a tap can be matched to it. Apps need a native rebuild to pick; without it the panel says so.
- 81932b6: The app reports whether the URL overlay is shown in its snapshot, and the panel's overlay button reads that state instead of keeping its own: it says "Show URL overlay" or "Hide URL overlay" and sends the opposite of what the device reports. After a relaunch the first press now shows the overlay instead of doing nothing.
- 1340cd3: The devtools panel serves the fonts its UI asks for instead of answering 404, gives each panel an id from its name so a saved layout survives the Telemetry and Session panels appearing, no longer hides each pane's tab strip under the panel content, shows themed and translucent colours in the Styles panel as hex with a swatch, and shows each telemetry record's details, such as an error's source and message. The on-device overlay keeps each line to one line, which also silences the Text renderer hint it raised.
- 4809c92: Release builds no longer import the devtools registration, a missing `__DEV__` no longer throws, and the client builds no snapshots while the panel isn't connected.
- a981d1a: Reuse unchanged iOS cell bindings, avoid unnecessary size scans in lists and combine bursts of inspector snapshots while preserving individual events.

  Lists without scroll consumers skip native scroll event delivery. Lists that track visible items reuse the last range while the data and visible indices stay the same. Percentage thresholds still update on every scroll.

- 19a5b1e: The development performance stream reports native GPU time separately from display callback intervals. On Android 12 and later this is each frame's GPU time from FrameMetrics. On iOS devices it is the GPU time charged to the app process. Presentation time is always reported as unavailable, because the probes do not own the rendered surfaces. GPU time that can't be measured is reported as unavailable with a reason: `platformUnsupported`, `osTooOld`, or a missing native module.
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
