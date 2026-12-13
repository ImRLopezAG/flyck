---
"flyck": patch
"@flyck/notifications": patch
"@flyck/activity": patch
"@flyck/purchases": patch
"@flyck/tasks": patch
"@flyck/share": patch
"@flyck/telemetry": patch
"@flyck/device": patch
---

Native listeners no longer outlive the JavaScript runtime that registered them. After a reload in development or a runtime restart, the app state, incoming URL, accessibility, network, screen capture, foreground notification, response, push token, Live Activity, transfer, background task, silent push, incoming share, connectivity, location and clipboard listeners used to keep calling the closed runtime, which logged "the underlying `Dispatcher` has already been destroyed" for each event. Purchases also kept requerying Play every 30 seconds for each closed runtime. Each listener is now removed when its runtime closes: through Nitro UI's runtime resources on Android (`RuntimeListeners`), and when the runtime releases the Hybrid object on iOS.
