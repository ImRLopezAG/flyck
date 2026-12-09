import { useSyncExternalStore } from "react";
import { ME } from "./directory";

export interface Profile {
  name: string;
  about: string;
  username: string;
  phone: string;
  link: string;
}

export type ProfileField = "name" | "about" | "username" | "link";

export const PROFILE_FIELDS: Record<ProfileField, { title: string; help: string }> = {
  name: { title: "Name", help: "People see this name in chats and calls." },
  about: { title: "About", help: "A line about you, under your name." },
  username: { title: "Username", help: "Others can find you by your username." },
  link: { title: "Links", help: "A link shown on your profile." },
};

let profile: Profile = { name: ME.name, about: ME.about, username: ME.username, phone: "+1 555 0100 1000", link: "" };
const listeners = new Set<() => void>();

export function getProfile(): Profile {
  return profile;
}

export function saveProfile(change: Partial<Profile>) {
  profile = { ...profile, ...change };
  for (const listener of listeners) listener();
}

export function useProfile(): Profile {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, getProfile);
}
