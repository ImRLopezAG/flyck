---
"@flyck/auth": patch
---

Signing out now always ends the session, whatever the biometric lock is doing at that moment. An unlock prompt that overlaps a sign-out, whether it started before or during it, no longer brings the signed-out user's tokens back, and nothing it read can be refreshed or survive a restart. Turning the lock on or off during a sign-out no longer leaves a copy of the tokens or of the user's session behind. Turning the lock on during a token refresh keeps the new refresh token. Turning the lock off right after an unlock no longer loses the tokens, and token requests waiting for an unlock at that moment resolve. A sign-out started just as the app locks no longer waits for an unlock, and if the sign-out fails, the credentials lock as asked.
