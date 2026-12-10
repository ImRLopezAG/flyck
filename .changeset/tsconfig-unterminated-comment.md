---
"flyck": patch
---

A tsconfig.json with a `/*` comment that is never closed now throws an error naming the file, instead of silently ignoring the rest of the file.
