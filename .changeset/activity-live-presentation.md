---
"@flyck/activity": minor
---

Live Activities get typed state fields, a presentation choice and the granted surface.

- New optional state fields `short`, `endsAt` and `icon`. On Android 16+ `short` is the status-bar chip text (`setShortCriticalText`), `endsAt` sets the notification time with a counting-down chronometer, and `icon` names the small drawable. On iOS they, `title`, `text` and `progress` reach the widget extension as optional typed fields of `FlyckActivityAttributes.ContentState`; extensions that declare only `json` and `url` keep decoding.
- `presentation: "island" | "notification"`, default `"island"` (unchanged behavior). `"notification"` posts the ongoing notification without the promotion request on Android, and an ordinary local notification on iOS.
- The handle has `presentation`, `surface` (`"island" | "notification" | "none"`, read live) and `onSurfaceChange`. On iOS declining the first-run Live Activities prompt reports `"none"`.
- `LiveActivity.canPromote()` and `LiveActivity.openPromotionSettings()`.
- A `short`, `icon` or `endsAt` of the wrong type throws; `progress` is clamped to 0–100 on both platforms, and Dates in the state reach the widget JSON as milliseconds.
