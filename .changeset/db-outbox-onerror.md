---
"@flyck/db": patch
---

`createOutbox` reports a mutation's final failure through a new `onError` option (console.error by default) instead of swallowing it.
