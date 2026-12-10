---
"@flyck/splash": patch
---

On iOS, the splash video reports its end even when it ends before `onEnd` is set (such as a missing file), and resumes playing after the app returns to the foreground.
