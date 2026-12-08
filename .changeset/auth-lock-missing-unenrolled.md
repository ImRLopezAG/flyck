---
"@flyck/auth": patch
---

The biometric lock ends the session when nothing is enrolled even before a protected item exists, and `signIn()` resolves signed in when protecting the new session fails instead of rejecting after the sign-in took effect.
