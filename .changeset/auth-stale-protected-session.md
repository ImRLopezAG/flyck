---
"@flyck/auth": patch
---

The biometric lock reads `enabled()` when the stored session is read, not when `createAuth` runs, deletes a protected item left behind on a signed-out start, and refuses an unlocked item that belongs to a different user than the session shown.
