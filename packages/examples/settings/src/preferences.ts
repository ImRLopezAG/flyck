import { useSyncExternalStore } from "react";
import { createCollection } from "@tanstack/db";
import { setColorScheme, type ColorSchemePreference } from "nitro-router";
import { setLocale, type Locale } from "nitro-router/i18n";
import { mmkvCollectionOptions } from "nitro-router/db";
import { toast, type ToastPosition } from "nitro-router/ui";

export interface Preferences {
  id: "preferences";
  theme: ColorSchemePreference;
  locale: Locale;
  toastPosition: ToastPosition;
  name: string;
  email: string;
  /** A `file://` URL of the chosen profile photo, or an empty string for none. */
  avatar: string;
}

export const DEFAULT_PREFERENCES: Preferences = {
  id: "preferences",
  theme: "system",
  locale: "en",
  toastPosition: "top",
  name: "Ada Lovelace",
  email: "ada@example.com",
  avatar: "",
};

const THEMES = ["system", "light", "dark"];
const LOCALES = ["en", "es"];
const POSITIONS = ["top", "center", "bottom"];

/** Accepts a stored row field by field: a field that is missing or no longer valid falls back to its default. */
function parse(input: unknown): Preferences {
  const row = (input ?? {}) as Partial<Record<keyof Preferences, unknown>>;
  const pick = <T extends string>(value: unknown, allowed: string[], fallback: T) =>
    (typeof value === "string" && allowed.includes(value) ? value : fallback) as T;
  const text = (value: unknown, fallback: string) => (typeof value === "string" ? value : fallback);
  return {
    id: "preferences",
    theme: pick(row.theme, THEMES, DEFAULT_PREFERENCES.theme),
    locale: pick(row.locale, LOCALES, DEFAULT_PREFERENCES.locale),
    toastPosition: pick(row.toastPosition, POSITIONS, DEFAULT_PREFERENCES.toastPosition),
    name: text(row.name, DEFAULT_PREFERENCES.name),
    email: text(row.email, DEFAULT_PREFERENCES.email),
    avatar: text(row.avatar, DEFAULT_PREFERENCES.avatar),
  };
}

// A minimal Standard Schema validator, so the app needs no validation library.
const schema = {
  "~standard": {
    version: 1 as const,
    vendor: "settings",
    validate: (input: unknown) => ({ value: parse(input) }),
  },
};

/** One row in an MMKV-backed collection holds every preference, so a relaunch finds them again. */
export const preferences = createCollection(
  mmkvCollectionOptions({ id: "settings-preferences", schema, getKey: () => "preferences" }),
);

let snapshot: Preferences = DEFAULT_PREFERENCES;
const refresh = () => {
  const stored = preferences.get("preferences");
  const next = stored === undefined ? DEFAULT_PREFERENCES : parse(stored);
  if (JSON.stringify(next) !== JSON.stringify(snapshot)) snapshot = next;
};
const listeners = new Set<() => void>();
let subscription: { unsubscribe(): void } | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  subscription ??= preferences.subscribeChanges(() => {
    refresh();
    listeners.forEach((notify) => notify());
  });
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      subscription?.unsubscribe();
      subscription = undefined;
    }
  };
}

/** The saved preferences, re-rendering on every change. */
export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribe, readPreferences, readPreferences);
}

/** The saved preferences right now. */
export function readPreferences(): Preferences {
  refresh();
  return snapshot;
}

/** Loads the saved row and applies it to the router: colour scheme, locale. Call once at launch. */
export async function loadPreferences(): Promise<Preferences> {
  await preferences.preload();
  const saved = readPreferences();
  applyPreferences(saved);
  return saved;
}

/** Hands the saved choices to the router. */
export function applyPreferences(saved: Preferences) {
  setColorScheme(saved.theme);
  void setLocale(saved.locale);
}

/** Saves some preferences, applies them at once and keeps them for the next launch. */
export async function savePreferences(patch: Partial<Omit<Preferences, "id">>) {
  const next = { ...readPreferences(), ...patch };
  const transaction =
    preferences.get("preferences") === undefined
      ? preferences.insert(next)
      : preferences.update("preferences", (draft) => void Object.assign(draft, patch));
  await transaction.when("settled");
  // Apply what the collection kept: a value that is no longer valid has fallen back to its default.
  const saved = readPreferences();
  if (patch.theme !== undefined) setColorScheme(saved.theme);
  if (patch.locale !== undefined) await setLocale(saved.locale);
  return saved;
}

/** The root's toast config: every toast shows at the saved position. */
export const toastDefaults = () => ({ position: readPreferences().toastPosition });

/** A toast; it appears where the saved preference says. */
export const notify = (title: string, description?: string) => toast({ title, description });
