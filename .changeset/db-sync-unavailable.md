---
"@flyck/db": patch
---

When a sync URL is given but the Turso SDK has no `setHttpImpl`, the database reports it on `syncStatus.error`, including in production builds.
