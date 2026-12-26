---
"flyck": patch
"@flyck/tasks": patch
"@flyck/share": patch
"@flyck/spotlight": patch
---

Keep cancelled offline writes cancelled after cache removal, honour video splash minimum durations, and restore fetch profiling correctly across targets. Contain toast and transfer listener errors, deliver incoming shares to every subscription, and let duplicate search indexing callers observe the same write result. Allow extension options with prototype names and clarify worker serialization errors.

Search indexing uses the last entry for each URL in a batch.
