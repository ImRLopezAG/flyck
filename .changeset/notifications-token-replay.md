---
"@flyck/notifications": patch
---

`onTokenChange` now first reports the current push token, so a token refreshed at launch before JS subscribed is not lost.
