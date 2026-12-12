import type { Plugin } from "rolldown";
// app-icons — begin
import { pngPath } from "flyck/cli-kit";
// app-icons — end

/** How a channel's notifications interrupt: `high` shows a heads-up banner, `min` stays silent. */
export type ChannelImportance = "min" | "low" | "default" | "high";

/** An Android notification channel `setup` declares; local notifications pick one by `id`. */
export interface NotificationChannel {
  id: string;
  name: string;
  importance?: ChannelImportance;
  description?: string;
}

/** The options of the `@flyck/notifications/plugin` entry in app.json. */
export interface NotificationsPluginOptions {
  // app-icons — begin
  /** Android's notification and Live Updates small icon: a white, alpha-only square PNG. */
  icon?: string;
  // app-icons — end
  ios?: {
    /** The APNs environment of the `aps-environment` entitlement. Defaults to `development`. */
    mode?: "development" | "production";
    /** Asks for provisional authorization: notifications arrive quietly without a prompt. */
    provisional?: boolean;
    /**
     * Shows `conversation` notifications as communication notifications, with the sender's picture:
     * adds the Communication Notifications entitlement and `INSendMessageIntent` to
     * `NSUserActivityTypes`. The app's App ID needs the capability too, which Xcode's automatic
     * signing adds.
     */
    communicationNotifications?: boolean;
  };
  android?: {
    /** `fcm` turns on Firebase Cloud Messaging push. Local notifications work without it. */
    provider?: "fcm";
    channels?: NotificationChannel[];
  };
}

const NAME = "@flyck/notifications/plugin";
const CHANNEL_ID = /^[A-Za-z0-9._-]+$/;
const IMPORTANCE: readonly ChannelImportance[] = ["min", "low", "default", "high"];

function record(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${NAME} option ${path} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function only(value: Record<string, unknown>, keys: readonly string[], path: string) {
  const unknown = Object.keys(value).find((key) => !keys.includes(key));
  if (unknown !== undefined) throw new Error(`Unknown ${NAME} option "${path}${unknown}".`);
}

function parseChannel(input: unknown, index: number, seen: Set<string>): NotificationChannel {
  const path = `android.channels[${index}]`;
  const value = record(input, path);
  only(value, ["id", "name", "importance", "description"], `${path}.`);
  const { id, name, importance, description } = value;
  if (typeof id !== "string" || !CHANNEL_ID.test(id)) {
    throw new Error(`${NAME} option ${path}.id must be letters, digits, ".", "_" or "-".`);
  }
  if (seen.has(id)) throw new Error(`${NAME} lists channel "${id}" twice.`);
  seen.add(id);
  if (typeof name !== "string" || name === "") throw new Error(`${NAME} option ${path}.name must be a string.`);
  if (importance !== undefined && !IMPORTANCE.includes(importance as ChannelImportance)) {
    throw new Error(`${NAME} option ${path}.importance must be one of ${IMPORTANCE.join(", ")}.`);
  }
  if (description !== undefined && typeof description !== "string") {
    throw new Error(`${NAME} option ${path}.description must be a string.`);
  }
  return {
    id,
    name,
    ...(importance === undefined ? {} : { importance: importance as ChannelImportance }),
    ...(description === undefined ? {} : { description }),
  };
}

/** Validates the notifications plugin's JSON options from app.json. */
export function parseNotifications(input: unknown): NotificationsPluginOptions {
  if (input === undefined || input === null) return {};
  const value = record(input, "options");
  only(value, ["ios", "android", "icon"], "");
  const options: NotificationsPluginOptions = {};
  // app-icons — begin
  if (value.icon !== undefined) options.icon = pngPath(value.icon, `${NAME} option icon`);
  // app-icons — end
  if (value.ios !== undefined) {
    const ios = record(value.ios, "ios");
    only(ios, ["mode", "provisional", "communicationNotifications"], "ios.");
    if (ios.mode !== undefined && ios.mode !== "development" && ios.mode !== "production") {
      throw new Error(`${NAME} option ios.mode must be "development" or "production".`);
    }
    if (ios.provisional !== undefined && typeof ios.provisional !== "boolean") {
      throw new Error(`${NAME} option ios.provisional must be true or false.`);
    }
    if (ios.communicationNotifications !== undefined && typeof ios.communicationNotifications !== "boolean") {
      throw new Error(`${NAME} option ios.communicationNotifications must be true or false.`);
    }
    options.ios = {
      ...(ios.mode === undefined ? {} : { mode: ios.mode }),
      ...(ios.provisional === undefined ? {} : { provisional: ios.provisional }),
      ...(ios.communicationNotifications === undefined
        ? {}
        : { communicationNotifications: ios.communicationNotifications }),
    };
  }
  if (value.android !== undefined) {
    const android = record(value.android, "android");
    only(android, ["provider", "channels"], "android.");
    if (android.provider !== undefined && android.provider !== "fcm") {
      throw new Error(`${NAME} option android.provider must be "fcm".`);
    }
    if (android.channels !== undefined && !Array.isArray(android.channels)) {
      throw new Error(`${NAME} option android.channels must be an array.`);
    }
    const seen = new Set<string>();
    options.android = {
      ...(android.provider === undefined ? {} : { provider: "fcm" as const }),
      ...(android.channels === undefined
        ? {}
        : { channels: (android.channels as unknown[]).map((channel, index) => parseChannel(channel, index, seen)) }),
    };
  }
  return options;
}

/**
 * The bundler half of `@flyck/notifications/plugin`: it checks the options at build time.
 * `flyck setup` reads the same entry and writes the native configuration.
 */
export default function notificationsPlugin(_context: unknown, options: unknown): Plugin {
  parseNotifications(options);
  return { name: "flyck:notifications" };
}
