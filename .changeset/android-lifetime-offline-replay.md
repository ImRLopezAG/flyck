---
"flyck": patch
"@flyck/db": patch
"@flyck/tasks": patch
"@flyck/notifications": patch
---

Keep Android background work alive across Activity teardown on the patched runtime, and test foreground notification decisions through `@flyck/notifications/testing`.

Pass `{ idempotencyKey }` to `outbox.enqueue` to coalesce matching pending writes across restarts. Send `context.meta.offlineMutationId` to a server that deduplicates retries after a lost acknowledgement.
