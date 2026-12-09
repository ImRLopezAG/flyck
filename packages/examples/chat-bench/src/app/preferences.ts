import { createStore, useSelector } from "flyck/store";

/** The settings the Settings pages change. */
export interface Preferences {
  readReceipts: boolean;
  secureScreens: boolean;
  /** Face ID, Touch ID or the fingerprint unlocks the app on return. */
  appLock: boolean;
  messageNotifications: boolean;
  reactionNotifications: boolean;
  groupNotifications: boolean;
  saveToPhotos: boolean;
  keepArchived: boolean;
  lessData: boolean;
  restrictContacts: boolean;
  /** Settings › Appearance: the conversation's background. */
  wallpaper: "doodles" | "plain";
  /** Settings › Appearance: the messages' text size. */
  fontSize: "small" | "medium" | "large";
  /** Settings › Developer › Feature flags: local values over the provider's defaults. */
  flagOverrides: Record<string, boolean | string>;
  /** Settings › Privacy › Share usage data, and whether the app has asked. */
  telemetryConsent: boolean;
  telemetryAsked: boolean;
  /** Whether the app has asked for notification permission after sign-in. */
  notificationsAsked: boolean;
  /** Messages sent, for the one review request after the tenth. */
  sentCount: number;
  reviewAsked: boolean;
  /** The chats in the system search index, so only those are removed from it. */
  indexedChats: string[];
}

export const DEFAULT_PREFERENCES: Preferences = {
  readReceipts: true,
  secureScreens: false,
  appLock: false,
  messageNotifications: true,
  reactionNotifications: true,
  groupNotifications: true,
  saveToPhotos: false,
  keepArchived: true,
  lessData: false,
  restrictContacts: false,
  wallpaper: "doodles",
  fontSize: "medium",
  flagOverrides: {},
  telemetryConsent: false,
  telemetryAsked: false,
  notificationsAsked: false,
  sentCount: 0,
  reviewAsked: false,
  indexedChats: [],
};

/** The preferences as a store. Change them through `setPreference`, which also saves them. */
export const preferencesStore = createStore<Preferences>(DEFAULT_PREFERENCES);

export const getPreferences = () => preferencesStore.state;

let loaded: Promise<void> = Promise.resolve();

/** Settles once the stored preferences were read, before the session and the lock read them. */
export const preferencesLoaded = () => loaded;

/** @internal Sets what {@link preferencesLoaded} waits for. */
export function setPreferencesLoad(load: Promise<void>) {
  loaded = load;
}

const changes = new Set<() => void>();

export function setPreference<K extends keyof Preferences>(name: K, value: Preferences[K]) {
  const preferences = preferencesStore.state;
  if (preferences[name] === value || JSON.stringify(preferences[name]) === JSON.stringify(value)) return;
  preferencesStore.setState(() => ({ ...preferences, [name]: value }));
  for (const change of changes) change();
}

/** Puts back stored preferences on launch. Not a change: nothing is written. */
export function replacePreferences(next: Preferences) {
  preferencesStore.setState(() => next);
}

/** Calls `listener` after each change the user makes. Returns a function that stops. */
export function onPreferencesChange(listener: () => void) {
  changes.add(listener);
  return () => void changes.delete(listener);
}

/** The preferences, or the slice `select` picks; re-renders only when that slice changes. */
export function usePreferences(): Preferences;
export function usePreferences<S>(select: (preferences: Preferences) => S): S;
export function usePreferences<S>(select?: (preferences: Preferences) => S): S | Preferences {
  return useSelector(preferencesStore, select ?? ((preferences: Preferences) => preferences as S));
}
