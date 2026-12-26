---
"@flyck/auth": patch
---

Signing out now always ends the session, whatever the biometric lock is doing at that moment. An unlock prompt that finishes after a sign-out no longer brings the signed-out user's tokens back, and nothing it read can be refreshed or survive a restart. Turning the lock on or off during a sign-out no longer leaves a copy of the tokens behind. Turning the lock on during a token refresh keeps the new refresh token. A sign-out started just as the app locks no longer waits for an unlock.
