---
"@flyck/auth": patch
---

Signing out now always ends the session, whatever the biometric lock is doing at that moment. An unlock prompt that overlaps a sign-out, whether it started before or during it and however late it finishes, no longer brings the signed-out user's tokens back, and nothing it read can be refreshed or survive a restart. Turning the lock on or off during a sign-out no longer leaves a copy of the tokens or of the user's session behind. Turning the lock on during a token refresh keeps the new refresh token. Turning the lock off right after an unlock no longer loses the tokens, and token requests waiting for an unlock at that moment resolve. A sign-out started just as the app locks no longer waits for an unlock, and if the sign-out fails, the credentials lock as asked, even when the lock's settings change meanwhile. Signing out again after a failed sign-out deletes the tokens the first one left in storage. Cancelling an unlock prompt while the credentials change no longer counts as an unlock. An unlock that overlaps a sign-out and a sign-in as someone else no longer ends the new user's session, and one that overlaps a token refresh keeps the new refresh token. Credentials deleted because they belong to another user, or because the enrolled faces or fingers changed, no longer come back through a second unlock that overlaps the deletion. A sign-in after the session ended no longer waits for an unlock when the app locked at that moment.

A sign-out that cannot delete the stored credentials now rejects with the session intact, locked if it was locked, so it can be retried. With Better Auth, a response still in flight during a sign-out no longer brings the session cookie back, nor does a request started while the cookies are being deleted or a slow write by another client that shares them, and signing out deletes the protected item once. A `lockRoute` written with a trailing slash now works.

Sign-in and sign-out run in call order. Starting either cancels earlier token reads with null.
Signing in and then signing out while locked now leaves you signed out, just as it does while unlocked.
If only the session summary fails to delete, the app reports signed out and you can retry the cleanup.

With the lock off, an app's own Better Auth client and the adapter share one stored cookie and session.
Turning the lock on moves the shared adapter session into protected storage.
With the lock on, the adapter's session is protected and an app's own client cannot keep a durable session because vault cleanup removes its plain cookie.
Late responses can no longer replace a newer session or attach old session data to a rotated token.
Cancelling a login or receiving an unchanged cookie keeps the previous session intact.
If a login fails after replacing credentials, the adapter signs out locally and tries to revoke any new cookie it installed.
Turning protection off while signed out now applies to the next login after a lock refresh.
Client sign-out clears the cookie when sending the request. A failed request leaves the device signed out and the provider session unrevoked.
If a login replaces the cookie before sign-out takes its first step, sign-out ends that login.
