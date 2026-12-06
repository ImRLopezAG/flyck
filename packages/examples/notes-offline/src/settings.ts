import { useSyncExternalStore } from "react";
import { createCollection } from "@tanstack/db";
import { mmkvCollectionOptions } from "nitro-router/db";
import { DEFAULT_SERVER_URL } from "./protocol";

export interface Settings {
  id: "settings";
  /** Off by default: the app is local-only until the user turns sync on. */
  syncEnabled: boolean;
  serverUrl: string;
  /** Where the last pull from the server stopped; a pull asks only for what changed after it. */
  cursor: number;
}

export const DEFAULT_SETTINGS: Settings = {
  id: "settings",
  syncEnabled: false,
  serverUrl: DEFAULT_SERVER_URL,
  cursor: 0,
};

/** Accepts a stored row field by field: a field that is missing or invalid falls back to its default. */
function parse(input: unknown): Settings {
  const row = (input ?? {}) as Partial<Record<keyof Settings, unknown>>;
  return {
    id: "settings",
    syncEnabled: row.syncEnabled === true,
    serverUrl: typeof row.serverUrl === "string" && row.serverUrl !== "" ? row.serverUrl : DEFAULT_SETTINGS.serverUrl,
    cursor: typeof row.cursor === "number" && Number.isSafeInteger(row.cursor) && row.cursor >= 0 ? row.cursor : 0,
  };
}

// A minimal Standard Schema validator, so the app needs no validation library.
const schema = {
  "~standard": { version: 1 as const, vendor: "notes", validate: (input: unknown) => ({ value: parse(input) }) },
};

/** One row in an MMKV-backed collection holds every setting, so a relaunch finds them again. */
export const settings = createCollection(
  mmkvCollectionOptions({ id: "notes-settings", schema, getKey: () => "settings" }),
);

let snapshot: Settings = DEFAULT_SETTINGS;
const refresh = () => {
  const stored = settings.get("settings");
  const next = stored === undefined ? DEFAULT_SETTINGS : parse(stored);
  if (JSON.stringify(next) !== JSON.stringify(snapshot)) snapshot = next;
};
const listeners = new Set<() => void>();
let subscription: { unsubscribe(): void } | undefined;
function subscribe(listener: () => void) {
  listeners.add(listener);
  subscription ??= settings.subscribeChanges(() => {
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

/** The settings right now. Call `loadSettings` once first in a process that starts without a screen. */
export function readSettings(): Settings {
  refresh();
  return snapshot;
}

export const useSettings = (): Settings => useSyncExternalStore(subscribe, readSettings, readSettings);

export async function loadSettings(): Promise<Settings> {
  await settings.preload();
  return readSettings();
}

/** Saves some settings and keeps them for the next launch. */
export async function saveSettings(patch: Partial<Omit<Settings, "id">>): Promise<Settings> {
  await loadSettings();
  const next = { ...readSettings(), ...patch };
  const transaction =
    settings.get("settings") === undefined
      ? settings.insert(next)
      : settings.update("settings", (draft) => void Object.assign(draft, patch));
  await transaction.when("settled");
  return readSettings();
}
