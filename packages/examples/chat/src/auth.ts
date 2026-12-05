import { createAuth, secureStore } from "nitro-router/auth";
import { createOidcAdapter } from "nitro-router/auth/oidc";
import { changeAppLock } from "./appLock";
import { API_URL, CLIENT_ID } from "./config";

/** Whether the app lock is on: a setting kept in the secure store so a cold start sees it. */
const LOCK_KEY = "chat.app-lock";
export const appLock = { enabled: false };

/** Reads the app lock setting once at launch. Unsigned simulator builds without a Keychain keep it off. */
export const lockSettingRead = secureStore.get(LOCK_KEY).then(
  (value) => void (appLock.enabled = value === "1"),
  () => {},
);

/**
 * Turns the app lock on or off. A device without an enrolled biometric cannot turn it on, and the
 * setting then goes back to what it was; if that cannot be completed it throws an `AppLockRollbackError`.
 */
export const setAppLock = (enabled: boolean) =>
  changeAppLock(enabled, {
    state: appLock,
    persist: (value) => secureStore.set(LOCK_KEY, value ? "1" : "0"),
    refresh: async () => void (await auth.lock?.refresh()),
  });

/**
 * Sign-in through the development OIDC provider in `server/`. A production app points the same
 * adapter at its identity provider, or swaps in `nitro-router/auth/workos`.
 */
const adapter = createOidcAdapter({
  issuer: API_URL,
  clientId: CLIENT_ID,
  redirectUri: "chat://auth/callback",
  postLogoutRedirectUri: "chat://auth/logout",
  scopes: ["profile", "offline_access"],
  // The dev provider is plain HTTP on localhost. Never enable this against a real provider.
  allowInsecureLocalhost: true,
});

export const auth = createAuth(
  {
    ...adapter,
    // The lock asks whether it is on right after the stored session is read, so read the setting first.
    getSession: async () => {
      await lockSettingRead;
      return adapter.getSession();
    },
  },
  {
    biometric: { enabled: () => appLock.enabled, lockAfter: "30s", prompt: "Unlock Chat" },
  },
);
