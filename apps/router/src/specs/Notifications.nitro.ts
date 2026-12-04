import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/Notifications";

/** The user's answer to the notification permission prompt. */
export type NotificationPermission = "granted" | "denied" | "provisional";

/** Which push service a token belongs to. */
export type PushTokenType = "apns" | "fcm";

/** The device's push token, which the app's server sends pushes to. */
export interface PushToken {
  type: PushTokenType;
  token: string;
}

/** A button on a notification; with `textInput` it opens a reply field. */
export interface NativeNotificationAction {
  id: string;
  title: string;
  textInput: boolean;
  /** The reply field's send button title. */
  buttonTitle?: string;
  placeholder?: string;
}

/** A local notification. At most one of `at`, `seconds` and `dailyHour` is set; none shows it now. */
export interface NativeNotificationRequest {
  id: string;
  title: string;
  body?: string;
  /** The app href a tap opens. */
  url?: string;
  /** Epoch milliseconds to show it at. */
  at?: number;
  /** Seconds from now to show it in. */
  seconds?: number;
  /** Shows it every day at this hour and `dailyMinute`, in the device's time zone. */
  dailyHour?: number;
  dailyMinute?: number;
  /** The Android channel id; the first channel `setup` declared when undefined. */
  channel?: string;
  /** The app icon's badge count (iOS), or the notification's count (Android). */
  badge?: number;
  actions: NativeNotificationAction[];
}

/** Stops a listener. */
export interface PushTokenSubscription {
  remove: () => void;
}

/**
 * Notification permission, push tokens and local notifications. `NitroRouterAppDelegate` takes
 * the APNs token callbacks and sets the notification-center delegate at launch; on Android the
 * FCM messaging service `setup` copies into the app reports tokens.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridNotifications" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridNotifications" },
})
export declare class Notifications extends HybridObject {
  public constructor();
  /** Shows the system prompt the first time, then resolves to the current answer. */
  requestPermission(): Promise<NotificationPermission>;
  /** Rejects when push is unavailable, such as Android without FCM configured. */
  getPushToken(): Promise<PushToken>;
  /** Receives each new token the push service issues. */
  addTokenListener(listener: (token: PushToken) => void): PushTokenSubscription;
  /** Schedules or replaces the local notification with the request's id. */
  schedule(request: NativeNotificationRequest): Promise<void>;
  /** Removes the notification with `id`, pending or shown. */
  cancel(id: string): void;
  /** Sets the app icon's badge (iOS). Android launchers count notifications instead. */
  setBadge(count: number): Promise<void>;
}
