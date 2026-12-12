---
"@flyck/activity": minor
---

The layout format gains an `image` node (additive within version 1: the widget renderers skip it), and `@flyck/activity/widget` exports `primitive`, `defined` and `layoutPalette` for packages that add primitives. The SwiftUI renderer is split into `FlyckLayoutRenderer.swift`, shared by every extension that draws layouts, and `FlyckWidgetRenderer.swift`. `flyck setup` adds one Notification Content Extension, `FlyckNotificationViews`, when the app has `*.notification.tsx` files with an `expanded` view, with a `flyck.view.<id>` category for each.
