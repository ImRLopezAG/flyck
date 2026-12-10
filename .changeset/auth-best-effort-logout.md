---
"@flyck/auth": patch
---

`signOut()` no longer rejects when the provider's logout request fails; the local session has already ended, and the failure is reported in development.
