import { useSyncExternalStore } from "react";
import { ME } from "./directory";

export interface Profile {
  name: string;
  about: string;
  username: string;
  phone: string;
  link: string;
  /** A photo the user picked, as a file path, or "" for the generated avatar. */
  photo: string;
}

export type ProfileField = "name" | "about" | "username" | "link";

/** The fields You › Profile can edit; their titles and help are in the editor, translated. */
export const PROFILE_FIELDS: readonly ProfileField[] = ["name", "about", "username", "link"];

let profile: Profile = {
  name: ME.name,
  about: ME.about,
  username: ME.username,
  phone: "+1 555 0100 1000",
  link: "",
  photo: "",
};
const listeners = new Set<() => void>();

export function getProfile(): Profile {
  return profile;
}

const changes = new Set<() => void>();

export function saveProfile(change: Partial<Profile>) {
  profile = { ...profile, ...change };
  for (const listener of listeners) listener();
  for (const listener of changes) listener();
}

/** Puts back the stored profile on launch, field by field. Not a change: nothing is written. */
export function replaceProfile(stored: object) {
  const next = { ...profile };
  for (const key of Object.keys(profile) as (keyof Profile)[]) {
    const value = (stored as Record<string, unknown>)[key];
    if (typeof value === "string") next[key] = value;
  }
  profile = next;
  for (const listener of listeners) listener();
}

/** Calls `listener` after each edit. Returns a function that stops. */
export function onProfileChange(listener: () => void) {
  changes.add(listener);
  return () => void changes.delete(listener);
}

export function useProfile(): Profile {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, getProfile);
}
