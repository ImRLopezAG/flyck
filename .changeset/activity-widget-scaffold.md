---
"@flyck/activity": minor
---

`flyck add widget <name>` creates a home-screen widget that reads `setWidgetData(name, …)`: on iOS a WidgetKit extension target (Info.plist, App Group entitlements, embed phase and a starter SwiftUI widget with `widgetURL`), on Android a Glance widget with its receiver and `appwidget-provider` info. Running it again changes nothing, and it never overwrites the starter sources. With `widgets.appGroup` set, `flyck setup` now also signs the app target with the entitlements it writes, so the App Group reaches the app, and keeps the group of each scaffolded widget extension in step with `app.json`.
