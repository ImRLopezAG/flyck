# @flyck/activity

## 0.0.1-alpha.1

### Patch Changes

- e913871: Android Live Updates now use UUID ids, keep the id → notification mapping in shared preferences so `end` works after the process restarts, and `start` throws when the app's notifications are disabled instead of returning an id for an update nobody sees.
- d89203d: On iOS, Live Activity updates and ends for the same activity apply in the order they were called.
- cc3b0e2: Live Activities get typed state fields, a presentation choice and the granted surface.

  - New optional state fields `short`, `endsAt` and `icon`. On Android 16+ `short` is the status-bar chip text (`setShortCriticalText`), `endsAt` sets the notification time with a counting-down chronometer, and `icon` names the small drawable. On iOS they, `title`, `text` and `progress` reach the widget extension as optional typed fields of `FlyckActivityAttributes.ContentState`; extensions that declare only `json` and `url` keep decoding.
  - `presentation: "island" | "notification"`, default `"island"` (unchanged behavior). `"notification"` posts the ongoing notification without the promotion request on Android, and an ordinary local notification on iOS.
  - The handle has `presentation`, `surface` (`"island" | "notification" | "none"`, read live) and `onSurfaceChange`. On iOS declining the first-run Live Activities prompt reports `"none"`.
  - `LiveActivity.canPromote()` and `LiveActivity.openPromotionSettings()`.
  - A `short`, `icon` or `endsAt` of the wrong type throws; `progress` is clamped to 0–100 on both platforms, and Dates in the state reach the widget JSON as milliseconds.

- 5909e84: The layout format gains an `image` node (additive within version 1: the widget renderers skip it), and `@flyck/activity/widget` exports `primitive`, `defined` and `layoutPalette` for packages that add primitives. The SwiftUI renderer is split into `FlyckLayoutRenderer.swift`, shared by every extension that draws layouts, and `FlyckWidgetRenderer.swift`. `flyck setup` adds one Notification Content Extension, `FlyckNotificationViews`, when the app has `*.notification.tsx` files with an `expanded` view, with a `flyck.view.<id>` category for each.
- b4497c2: Home-screen widgets written in React. A `*.widget.tsx` file under the routes folder declares a widget with `createWidget(id)({ families, validateData, component })` from the new `@flyck/activity/widget` entry. Its primitives are `VStack`, `HStack`, `Text`, `Gauge`, `ProgressView`, `Spacer` and a typed `Link`. `useWidget({ from })` and `getWidget(id)` use the widget by id, typed through a generated `widgets.gen.ts`. `setData` renders the component to a versioned JSON layout, stores it and reloads the widget. Calls in one tick are coalesced, and a widget is not reloaded when its layout is unchanged or nobody has installed it. `flyck setup` registers one native widget kind per file, drawn by prebuilt SwiftUI and Glance renderers that resolve colour names natively, so widgets follow dark mode. While the dev server runs, an empty widget file is filled with a template, and the build fails when a widget file imports a route or the router. The native module gains `getWidgetData` and `installedWidgetKinds`.
- b36e203: `flyck add widget <name>` creates a home-screen widget that reads `setWidgetData(name, …)`: on iOS a WidgetKit extension target (Info.plist, App Group entitlements, embed phase and a starter SwiftUI widget with `widgetURL`), on Android a Glance widget with its receiver and `appwidget-provider` info. Running it again changes nothing, and it never overwrites the starter sources. With `widgets.appGroup` set, `flyck setup` now also signs the app target with the entitlements it writes, so the App Group reaches the app, and keeps the group of each scaffolded widget extension in step with `app.json`.
- a981d1a: Preserve callback receivers, share the clipboard listener across mounted readers, and isolate widget and feature flag subscriber errors. Distinguish absent drawer parameters from literal strings and validate release names before generating artifacts.
- 3ffedb5: A `*.notification.tsx` view's `<Image src>` takes a base64 `data:` URL, and the new `notificationImage(image)` turns a bundled image (`import avatar from "./maya.png"`) into one, as conversation avatars are sent. A notification view can now show the app's own avatars instead of web URLs.
- 0e4bdd4: Native listeners no longer outlive the JavaScript runtime that registered them. After a reload in development or a runtime restart, the app state, incoming URL, accessibility, network, screen capture, foreground notification, response, push token, Live Activity, transfer, background task, silent push, incoming share, connectivity, location and clipboard listeners used to keep calling the closed runtime, which logged "the underlying `Dispatcher` has already been destroyed" for each event. Purchases also kept requerying Play every 30 seconds for each closed runtime. Each listener is now removed when its runtime closes: through Nitro UI's runtime resources on Android (`RuntimeListeners`), and when the runtime releases the Hybrid object on iOS.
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
