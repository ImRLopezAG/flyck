---
"flyck": patch
"@flyck/db": patch
---

Restore valid offline writes in a single batch, reuse unchanged entries during live saves and preserve concurrent Query clients’ pending writes in shared storage. Outbox error handlers now receive terminal failures after a restart.
