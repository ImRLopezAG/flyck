---
"@flyck/env": patch
---

Under Bun, a process variable that is only Bun's copy of `.env`, `.env.local` or `.env.[NODE_ENV]` no longer beats a platform file such as `.env.ios`. Any other process value still wins.
