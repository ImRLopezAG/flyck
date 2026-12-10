---
"@flyck/db": patch
---

Using the outer database inside a `transaction` callback now rejects with a clear error instead of hanging.
