---
"@flyck/tasks": patch
---

On Android a cancelled transfer, or one replaced by starting the same id again, reports no result and never overwrites the destination file, so only the new transfer reports. `transfers.cancel` documents this.
