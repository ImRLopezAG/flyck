---
"@flyck/activity": patch
---

Android Live Updates now use UUID ids, keep the id → notification mapping in shared preferences so `end` works after the process restarts, and `start` throws when the app's notifications are disabled instead of returning an id for an update nobody sees.
