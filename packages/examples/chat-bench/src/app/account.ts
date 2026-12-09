import { biometrics } from "@flyck/auth";
import { Alert } from "@flyck/ui";
import { useSyncExternalStore } from "react";
import { getPreferences, setPreference } from "./preferences";
import { auth } from "./session";

/** The session state, re-rendering on sign-in and sign-out. */
export function useAuth() {
  return useSyncExternalStore(auth.subscribe, auth.state);
}

export const signOut = () => auth.signOut();

/**
 * Turns the app lock on or off. A device without an enrolled biometric cannot turn it on: the
 * switch goes back and an alert says why.
 */
export async function setAppLock(enabled: boolean) {
  if (enabled) {
    const status = await biometrics.status();
    if (!status.available || !status.enrolled) {
      setPreference("appLock", false);
      await Alert.show({
        title: "Biometrics not set up",
        message: "Set up Face ID, Touch ID or a fingerprint in the system settings, then turn the app lock on.",
      });
      return false;
    }
  }
  setPreference("appLock", enabled);
  await auth.lock?.refresh();
  return getPreferences().appLock;
}
