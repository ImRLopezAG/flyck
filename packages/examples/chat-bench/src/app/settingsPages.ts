import { useT } from "@flyck/i18n";
import type { PlatformIcon } from "@flyck/ui";

export type SettingsPageId =
  | "account"
  | "privacy"
  | "chats"
  | "appearance"
  | "notifications"
  | "storage"
  | "language"
  | "parental"
  | "developer"
  | "help"
  | "invite";

export interface SettingsPage {
  id: SettingsPageId;
  icon: PlatformIcon;
  /** 0: the account's settings, 1: the developer section, 2: help and sharing. */
  group: 0 | 1 | 2;
}

export const SETTINGS_PAGES: readonly SettingsPage[] = [
  { id: "account", icon: { ios: "key" }, group: 0 },
  { id: "privacy", icon: { ios: "lock" }, group: 0 },
  { id: "chats", icon: { ios: "message" }, group: 0 },
  { id: "appearance", icon: { ios: "paintbrush" }, group: 0 },
  { id: "notifications", icon: { ios: "bell.badge" }, group: 0 },
  { id: "storage", icon: { ios: "arrow.up.arrow.down" }, group: 0 },
  { id: "language", icon: { ios: "globe" }, group: 0 },
  { id: "parental", icon: { ios: "figure.and.child.holdinghands" }, group: 0 },
  { id: "developer", icon: { ios: "hammer" }, group: 1 },
  { id: "help", icon: { ios: "questionmark.circle" }, group: 2 },
  { id: "invite", icon: { ios: "person.2" }, group: 2 },
];

export const settingsPage = (id: string) => SETTINGS_PAGES.find((page) => page.id === id);

/** Each page's title in the app's language. */
export function useSettingsTitles(): Record<SettingsPageId, string> {
  const t = useT();
  return {
    account: t("Account"),
    privacy: t("Privacy"),
    chats: t("Chats"),
    appearance: t("Appearance"),
    notifications: t("Notifications"),
    storage: t("Storage and data"),
    language: t("Language"),
    parental: t("Parental controls"),
    developer: t("Feature flags"),
    help: t("Help and feedback"),
    invite: t("Invite a friend"),
  };
}
