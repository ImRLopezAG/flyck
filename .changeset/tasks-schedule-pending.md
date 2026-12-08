---
"@flyck/tasks": patch
---

On iOS, a background task's request is submitted again only when its schedule changed or none is pending, so launches no longer push a long-interval task's next run back each time.
