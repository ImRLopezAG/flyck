import "./augment";
import "./register";
import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import { hrefOf, type RouteTarget } from "flyck/kit";
import type {
  NativeNotificationRequest,
  NotificationPermission,
  Notifications,
  PushToken,
} from "./specs/Notifications.nitro";
import { nativeNotifications } from "./native";
import {
  conversationNotificationId,
  conversationText,
  nativeConversation,
  type NotificationConversation,
} from "./conversation";

export type { NotificationPermission, PushToken };
export type {
  ConversationMessage,
  ConversationPerson,
  NotificationConversation,
  NotificationImage,
} from "./conversation";
export { notificationImage } from "./conversation";

/** When a local notification shows: at a time, after a delay, or every day at an hour. */
export type NotificationTrigger =
  | { at: Date | number }
  | { seconds: number }
  | { repeat: "daily"; hour: number; minute?: number };

/** A button on a notification. With `textInput` it opens a reply field. */
export interface NotificationAction {
  id: string;
  title: string;
  textInput?: boolean | { placeholder?: string; buttonTitle?: string };
}

/** A plain notification's text: `title` is required. */
interface PlainContent {
  title: string;
  body?: string;
  conversation?: undefined;
}

/**
 * A message notification: the conversation gives the text, and `title` and `body` only replace
 * what shows where the platform has no conversation style.
 */
interface ConversationContent {
  title?: string;
  body?: string;
  conversation: NotificationConversation;
}

/**
 * What a notification shows, besides the route a tap opens: what a `*.notification.tsx` file's
 * `content` returns.
 */
export type NotificationFields = (PlainContent | ConversationContent) & {
  /** The Android channel id from the plugin's `android.channels`; the first one when left out. */
  channel?: string;
  /** The app icon's badge count on iOS; the notification's count on Android. */
  badge?: number;
  actions?: NotificationAction[];
};

/** When and as what a notification shows. */
export interface NotificationTiming {
  /**
   * Replaces a pending or shown notification with the same id. Generated when left out; a
   * conversation's is `conversation:<id>`, so each message updates the chat's one notification.
   */
  id?: string;
  /** Shows it now when left out. */
  trigger?: NotificationTrigger;
}

export type ScheduleOptions<
  TRouter extends AnyRouter = RegisteredRouter,
  TTo extends string | undefined = string,
> = RouteTarget<TRouter, TTo> & NotificationFields & NotificationTiming;

function required(): Notifications {
  const native = nativeNotifications();
  if (native === undefined) throw new Error("flyck: notifications need flyck's native module.");
  return native;
}

/**
 * Asks for permission to show notifications: the system prompt the first time, the stored answer
 * after. Resolves to `provisional` on iOS when the plugin's `ios.provisional` is on and the user
 * has not answered yet. Push registration starts once permission is granted.
 */
export async function requestPermission(): Promise<NotificationPermission> {
  return required().requestPermission();
}

/**
 * The device's push token: APNs on iOS, FCM on Android when the plugin's `android.provider` is
 * `fcm`. Rejects when push is unavailable.
 */
export async function getPushToken(): Promise<PushToken> {
  return required().getPushToken();
}

/**
 * Calls `listener` with the current push token, then with each new one the service issues.
 * Returns a function that stops it.
 */
export function onTokenChange(listener: (token: PushToken) => void): () => void {
  const native = nativeNotifications();
  let active = true;
  let heard = false;
  const subscription = native?.addTokenListener((token) => {
    heard = true;
    if (active) listener(token);
  });
  // The native side reports a token only when it differs from the last one it saw, even if no JS
  // listener existed then (a token refreshed at launch before JS subscribed). Replay the current one.
  native
    ?.getPushToken()
    .then((token) => {
      if (active && !heard) {
        heard = true;
        listener(token);
      }
    })
    .catch(() => {});
  return () => {
    active = false;
    subscription?.remove();
  };
}

let counter = 0;
const newId = () => `flyck-${Date.now().toString(36)}-${(counter++).toString(36)}`;

function triggerFields(trigger: NotificationTrigger | undefined): Partial<NativeNotificationRequest> {
  if (trigger === undefined) return {};
  if ("seconds" in trigger) {
    if (!(trigger.seconds > 0)) throw new Error("flyck: a notification's trigger.seconds must be above 0.");
    return { seconds: trigger.seconds };
  }
  if ("at" in trigger) return { at: typeof trigger.at === "number" ? trigger.at : trigger.at.getTime() };
  const { hour, minute = 0 } = trigger;
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new Error("flyck: a daily notification's hour must be a whole number from 0 to 23.");
  }
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
    throw new Error("flyck: a daily notification's minute must be a whole number from 0 to 59.");
  }
  return { dailyHour: hour, dailyMinute: minute };
}

/**
 * Schedules a local notification and resolves to its id. `to` and `params` are typed like a
 * `Link`; the href they build is stored in the notification as its `url`.
 */
export async function schedule<
  TRouter extends AnyRouter = RegisteredRouter,
  const TTo extends string | undefined = undefined,
>(options: ScheduleOptions<TRouter, TTo>): Promise<string> {
  const native = required();
  const request = await toRequest(options as ScheduleOptions<AnyRouter, string | undefined>);
  await native.schedule(request);
  return request.id;
}

/** The native request of a notification's options. @internal */
export async function toRequest(
  options: ScheduleOptions<AnyRouter, string | undefined>,
  extra: Pick<NativeNotificationRequest, "kind" | "view"> = {},
): Promise<NativeNotificationRequest> {
  const {
    id: givenId,
    title: givenTitle,
    body: givenBody,
    conversation: givenConversation,
    trigger,
    channel,
    badge,
    actions = [],
    ...target
  } = options;
  const conversation = givenConversation === undefined ? undefined : await nativeConversation(givenConversation);
  const fallback = conversation === undefined ? undefined : conversationText(conversation);
  const title = givenTitle ?? fallback?.title;
  if (typeof title !== "string") throw new Error("flyck: a notification needs a title.");
  const body = givenBody ?? fallback?.body;
  const id = givenId ?? (conversation === undefined ? newId() : conversationNotificationId(conversation.id));
  return {
    id,
    title,
    ...(body === undefined ? {} : { body }),
    ...(target.to === undefined ? {} : { url: hrefOf(target) }),
    ...triggerFields(trigger),
    ...(channel === undefined ? {} : { channel }),
    ...(badge === undefined ? {} : { badge }),
    actions: actions.map(({ id: actionId, title: actionTitle, textInput }) => {
      const input = typeof textInput === "object" ? textInput : {};
      return {
        id: actionId,
        title: actionTitle,
        textInput: textInput !== undefined && textInput !== false,
        ...(input.placeholder === undefined ? {} : { placeholder: input.placeholder }),
        ...(input.buttonTitle === undefined ? {} : { buttonTitle: input.buttonTitle }),
      };
    }),
    ...(conversation === undefined ? {} : { conversation }),
    ...(extra.kind === undefined ? {} : { kind: extra.kind }),
    ...(extra.view === undefined ? {} : { view: extra.view }),
  };
}

/** Schedules a native request; the notification files' `notify` uses it. @internal */
export async function scheduleRequest(request: NativeNotificationRequest): Promise<string> {
  await required().schedule(request);
  return request.id;
}

/**
 * Removes the conversation's notifications and the history they kept, as when its chat opens in
 * the app. On Android it also reports the conversation's shortcut as used, which ranks it higher
 * in the share sheet and the launcher.
 */
export function clearConversation(id: string): void {
  nativeNotifications()?.clearConversation(id);
}

/** Removes the notification with `id`, whether pending or already shown. */
export function cancel(id: string): void {
  nativeNotifications()?.cancel(id);
}

/** Sets the app icon's badge count on iOS; 0 clears it. Android launchers count notifications. */
export async function setBadge(count: number): Promise<void> {
  await nativeNotifications()?.setBadge(count);
}

// notifications-routing — begin
export type {
  ForegroundPresentation,
  NotificationActionArgs,
  NotificationForegroundArgs,
  NotificationRouteOptions,
} from "./routing";
// notifications-routing — end

// react-notifications — begin
export {
  getNotification,
  notify,
  registerNotifications,
  type NotificationData,
  type NotificationHandle,
  type NotificationId,
  type NotificationInput,
  type NotifyOptions,
  type RegisteredNotifications,
} from "./views";
// react-notifications — end

// notifications-silent — begin
export { onSilentPush, type SilentPush, type SilentPushHandler } from "./silent";
// notifications-silent — end
