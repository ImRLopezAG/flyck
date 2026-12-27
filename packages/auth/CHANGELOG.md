# @flyck/auth

## 0.0.1-alpha.1

### Patch Changes

- 8e83b4b: `signOut()` no longer rejects when the provider's logout request fails; the local session has already ended, and the failure is reported in development.
- f878365: The biometric lock locks on return when the device clock was set back while the app was in the background, instead of not locking at all.
- d56df3a: The biometric lock ends the session when nothing is enrolled even before a protected item exists, and `signIn()` resolves signed in when protecting the new session fails instead of rejecting after the sign-in took effect.
- 119c702: An offline cold start keeps the stored session instead of signing the user out; only a refresh that reports the session gone ends it.
- d20a080: The OIDC adapter caches the provider's signing keys (refetching for an unknown key id) instead of fetching the JWKS on every ID-token check, and accepts token responses whose `expires_in` is missing or a numeric string.
- e265ab9: A silent token refresh no longer notifies `subscribe` listeners, so the router stops re-running every loader on each refresh; only a change of status or user does.
- c5d82f2: `secureStore.set` writes the new value before deleting the copy under the other protection, so a crash mid-write never loses the stored value (such as a rotated refresh token). The native module gains `secureDeleteCopy(key, protectedCopy)`.
- 5b19b72: Signing in again after a sign-out goes home instead of reopening the screen the user signed out from as the only screen in the stack, such as an account page with no back button. A deep link opened while signed out still continues to its target after sign-in.
- be6afec: The biometric lock reads `enabled()` when the stored session is read, not when `createAuth` runs, deletes a protected item left behind on a signed-out start, and refuses an unlocked item that belongs to a different user than the session shown.
- 101633c: Signing out now always ends the session, whatever the biometric lock is doing at that moment. An unlock prompt that overlaps a sign-out, whether it started before or during it and however late it finishes, no longer brings the signed-out user's tokens back, and nothing it read can be refreshed or survive a restart. Turning the lock on or off during a sign-out no longer leaves a copy of the tokens or of the user's session behind. Turning the lock on during a token refresh keeps the new refresh token. Turning the lock off right after an unlock no longer loses the tokens, and token requests waiting for an unlock at that moment resolve. A sign-out started just as the app locks no longer waits for an unlock, and if the sign-out fails, the credentials lock as asked, even when the lock's settings change meanwhile. Signing out again after a failed sign-out deletes the tokens the first one left in storage. Cancelling an unlock prompt while the credentials change no longer counts as an unlock. An unlock that overlaps a sign-out and a sign-in as someone else no longer ends the new user's session, and one that overlaps a token refresh keeps the new refresh token. Credentials deleted because they belong to another user, or because the enrolled faces or fingers changed, no longer come back through a second unlock that overlaps the deletion. A sign-in after the session ended no longer waits for an unlock when the app locked at that moment.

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

- c031821: An unlock while a token refresh is in flight no longer leaves the credentials locked once the refresh ends, which made `getToken` hang.
- Updated dependencies [bc4f34f]
- Updated dependencies [c1ed34a]
- Updated dependencies [9750882]
- Updated dependencies [421ac2d]
- Updated dependencies [a981d1a]
- Updated dependencies [fcf07d1]
- Updated dependencies [fd53a59]
- Updated dependencies [9a5f0bc]
- Updated dependencies [82c43f1]
- Updated dependencies [8205d83]
- Updated dependencies [0bb88f4]
- Updated dependencies [279b1fb]
- Updated dependencies [cc30e0e]
- Updated dependencies [8ae65e6]
- Updated dependencies [8fe78ad]
- Updated dependencies [e0c2269]
- Updated dependencies [a981d1a]
- Updated dependencies [93c021f]
- Updated dependencies [d3faf06]
- Updated dependencies [27bb1f4]
- Updated dependencies [fca3ae1]
- Updated dependencies [f5ef71d]
- Updated dependencies [19a5b1e]
- Updated dependencies [f9abbd7]
- Updated dependencies [73d079d]
- Updated dependencies [ea1ddc4]
- Updated dependencies [ccb84fe]
- Updated dependencies [16c8317]
- Updated dependencies [0bd5c4e]
- Updated dependencies [40aa498]
- Updated dependencies [c30a58f]
- Updated dependencies [a981d1a]
- Updated dependencies [8f5242d]
- Updated dependencies [e6c2c64]
- Updated dependencies [cd72b0c]
- Updated dependencies [c03b5b8]
- Updated dependencies [2ec6af8]
- Updated dependencies [c3d7879]
- Updated dependencies [84b9c2a]
- Updated dependencies [8b4d3c1]
- Updated dependencies [0e4bdd4]
- Updated dependencies [ce8fee0]
- Updated dependencies [14e5d2d]
- Updated dependencies [71980e6]
- Updated dependencies [4984930]
- Updated dependencies [db821eb]
- Updated dependencies [e7c29a4]
- Updated dependencies [ab720d2]
- Updated dependencies [20bd523]
  - flyck@0.0.1-alpha.1

## 0.0.1-alpha.0

### Patch Changes

- Updated dependencies
  - flyck@0.0.1-alpha.0
