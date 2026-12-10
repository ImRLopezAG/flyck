import { createStore, useSelector } from "flyck/store";
import { ME } from "./directory";

export interface Profile {
  name: string;
  about: string;
  username: string;
  phone: string;
  link: string;
  /** A photo the user picked, as a file path, or "" for the generated avatar. */
  photo: string;
  /** A short note shown in a bubble over the avatar on You. */
  note: string;
}

export type ProfileField = "name" | "about" | "username" | "link";

/** The fields You › Profile can edit; their titles and help are in the editor, translated. */
export const PROFILE_FIELDS: readonly ProfileField[] = ["name", "about", "username", "link"];

/** The user's profile as a store; edits go through `saveProfile`, which also saves it. */
export const profileStore = createStore<Profile>({
  name: ME.name,
  about: ME.about,
  username: ME.username,
  phone: "+1 555 0100 1000",
  link: "",
  photo: "",
  note: "Trail day ⛰️",
});

export function getProfile(): Profile {
  return profileStore.state;
}

const changes = new Set<() => void>();

export function saveProfile(change: Partial<Profile>) {
  profileStore.setState((profile) => ({ ...profile, ...change }));
  for (const listener of changes) listener();
}

/** Puts back the stored profile on launch, field by field. Not a change: nothing is written. */
export function replaceProfile(stored: object) {
  const next = { ...profileStore.state };
  for (const key of Object.keys(next) as (keyof Profile)[]) {
    const value = (stored as Record<string, unknown>)[key];
    if (typeof value === "string") next[key] = value;
  }
  profileStore.setState(() => next);
}

/** Calls `listener` after each edit. Returns a function that stops. */
export function onProfileChange(listener: () => void) {
  changes.add(listener);
  return () => void changes.delete(listener);
}

/** The profile, or the slice `select` picks; re-renders only when that slice changes. */
export function useProfile(): Profile;
export function useProfile<S>(select: (profile: Profile) => S): S;
export function useProfile<S>(select?: (profile: Profile) => S): S | Profile {
  return useSelector(profileStore, select ?? ((profile: Profile) => profile as S));
}
