---
"@flyck/auth": patch
---

An unlock while a token refresh is in flight no longer leaves the credentials locked once the refresh ends, which made `getToken` hang.
