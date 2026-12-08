---
"@flyck/tasks": patch
---

On iOS, `finishInBackground` ends its background task once, even when the deadline arrives before the work completes.
