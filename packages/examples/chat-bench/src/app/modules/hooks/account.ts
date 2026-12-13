import { biometrics } from "@flyck/auth";
import { useSyncExternalStore } from "react";
import { getPreferences, setPreference } from "../../../lib/preferences";
import { auth } from "../../../lib/session";

/** The session state, re-rendering on sign-in and sign-out. */
export function useAuth() {
  return useSyncExternalStore(auth.subscribe, auth.state);
}

export const signOut = () => auth.signOut();

/**
 * Turns the app lock on or off, and resolves with whether it is on. A device without an enrolled
 * biometric cannot turn it on: the switch goes back, and the screen says why.
 */
export async function setAppLock(enabled: boolean) {
  if (enabled) {
    const status = await biometrics.status();
    if (!status.available || !status.enrolled) {
      setPreference("appLock", false);
      return false;
    }
  }
  setPreference("appLock", enabled);
  await auth.lock?.refresh();
  return getPreferences().appLock;
}
