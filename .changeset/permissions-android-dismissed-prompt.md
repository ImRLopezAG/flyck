---
"@flyck/permissions": patch
"flyck": patch
---

On Android a permission prompt the user dismissed (back or tap outside) is now reported as `denied`, so `request()` asks again. `blocked` is reported only when the system refused for good: it answered without showing a dialog, or the user denied a prompt that already offered a rationale.
