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
  // react-notifications — begin
  /** The `*.notification.tsx` id that built it, which names its iOS category when it has a view. */
  kind?: string;
  /** The custom view's layout JSON, drawn as RemoteViews on Android and by the content extension on iOS. */
  view?: string;
  // react-notifications — end
}

// notifications-routing — begin
/** A notification that arrived while the app is in the foreground; JavaScript answers how to show it. */
export interface NativeForegroundNotification {
  /** Names this arrival in `presentForeground`. */
  requestId: string;
  notificationId: string;
  title?: string;
  body?: string;
  url?: string;
  /** The payload's custom data as a JSON object. */
  data: string;
}

/** The user chose an action button on a notification, or sent a reply. */
export interface NativeNotificationResponse {
  notificationId: string;
  actionId: string;
  /** The reply text of an action with a text field. */
  text?: string;
  url?: string;
  /** The payload's custom data as a JSON object. */
  data: string;
}
// notifications-routing — end

/** Stops a listener. */
export interface PushTokenSubscription {
  remove: () => void;
}

/**
 * Notification permission, push tokens and local notifications. `FlyckAppDelegate` takes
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
  // notifications-routing — begin
  /**
   * Receives notifications that arrive while the app is in the foreground, each to be answered
   * with `presentForeground`. Without a listener they show as banners.
   */
  addForegroundListener(listener: (notification: NativeForegroundNotification) => void): PushTokenSubscription;
  /** Shows the foreground arrival `requestId` as `banner`, or drops it with `none`. */
  presentForeground(requestId: string, presentation: string): void;
  /** Receives action buttons and replies, including ones chosen before the listener was added. */
  addResponseListener(listener: (response: NativeNotificationResponse) => void): PushTokenSubscription;
  // notifications-routing — end
  // notifications-silent — begin
  /**
   * Receives each silent push (`content-available` on iOS, a data message on Android), including
   * ones that woke the app before the handler was set. `data` is the payload's custom data as a
   * JSON object. `onExpire` is called when the OS deadline arrives before `completeSilent`.
   */
  setSilentHandler(onPush: (pushId: string, data: string) => void, onExpire: (pushId: string) => void): void;
  /** Reports that the handlers for `pushId` finished, so the OS can suspend the app again. */
  completeSilent(pushId: string, success: boolean): void;
  // notifications-silent — end
}
