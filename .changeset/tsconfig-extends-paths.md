---
"flyck": patch
---

`flyck setup` no longer adds an `@/*` paths entry when tsconfig.json inherits `paths` through `extends`, and ignores commented-out keys.
