---
"@flyck/env": patch
---

A value already in the process environment now always wins over `.env` files. The heuristic that treated a process value equal to a file value as Bun's copy of that file is gone.
