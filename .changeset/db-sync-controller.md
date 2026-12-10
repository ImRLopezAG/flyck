---
"@flyck/db": patch
---

Sync: the root's policy now replaces the temporary one from an earlier headless `syncDatabase`, overlapping headless syncs no longer dispose each other's controller, and failed pushes are retried with backoff and reported once per failure streak.
