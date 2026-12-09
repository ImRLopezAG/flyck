import type { PlatformIcon } from "@flyck/ui";

export interface SettingsPage {
  id: string;
  title: string;
  icon: PlatformIcon;
  group: 0 | 1;
}

export const SETTINGS_PAGES: readonly SettingsPage[] = [
  { id: "account", title: "Account", icon: { ios: "key" }, group: 0 },
  { id: "privacy", title: "Privacy", icon: { ios: "lock" }, group: 0 },
  { id: "chats", title: "Chats", icon: { ios: "message" }, group: 0 },
  { id: "appearance", title: "Appearance", icon: { ios: "paintbrush" }, group: 0 },
  { id: "notifications", title: "Notifications", icon: { ios: "bell.badge" }, group: 0 },
  { id: "storage", title: "Storage and data", icon: { ios: "arrow.up.arrow.down" }, group: 0 },
  { id: "parental", title: "Parental controls", icon: { ios: "figure.and.child.holdinghands" }, group: 0 },
  { id: "help", title: "Help and feedback", icon: { ios: "questionmark.circle" }, group: 1 },
  { id: "invite", title: "Invite a friend", icon: { ios: "person.2" }, group: 1 },
];

export const settingsPage = (id: string) => SETTINGS_PAGES.find((page) => page.id === id);
