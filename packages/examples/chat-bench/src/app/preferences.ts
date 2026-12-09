import { useSyncExternalStore } from "react";

/** The settings the Settings pages change. */
export interface Preferences {
  readReceipts: boolean;
  secureScreens: boolean;
  messageNotifications: boolean;
  reactionNotifications: boolean;
  groupNotifications: boolean;
  saveToPhotos: boolean;
  keepArchived: boolean;
  lessData: boolean;
  restrictContacts: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  readReceipts: true,
  secureScreens: false,
  messageNotifications: true,
  reactionNotifications: true,
  groupNotifications: true,
  saveToPhotos: false,
  keepArchived: true,
  lessData: false,
  restrictContacts: false,
};

let preferences = DEFAULT_PREFERENCES;
const listeners = new Set<() => void>();

export const getPreferences = () => preferences;

export function setPreference<K extends keyof Preferences>(name: K, value: Preferences[K]) {
  preferences = { ...preferences, [name]: value };
  for (const listener of listeners) listener();
}

export function usePreferences(): Preferences {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, getPreferences);
}
