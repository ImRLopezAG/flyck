---
"@flyck/auth": patch
---

An offline cold start keeps the stored session instead of signing the user out; only a refresh that reports the session gone ends it.
