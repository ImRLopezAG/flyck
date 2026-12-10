---
"@flyck/env": patch
---

A `__proto__` name in a `.env` file is now ignored with a warning naming the file, and the loaded env records have no prototype a name could reach.
