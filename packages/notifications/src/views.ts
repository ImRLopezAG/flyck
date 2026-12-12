import type { AnyRouter } from "@tanstack/router-core";
import type { Register } from "flyck";
import { getTheme } from "flyck/kit";
import type { NativeNotificationRequest } from "./specs/Notifications.nitro";
import type { AnyNotification, Notification } from "./notification/createNotification";
import { scheduleRequest, toRequest, type NotificationTiming, type ScheduleOptions } from "./index";

/** The app's notifications by id, as the generated `notifications.gen.ts` registers them. */
export type RegisteredNotifications = Register extends { notifications: infer TNotifications }
  ? TNotifications
  : Record<string, AnyNotification>;

/** A notification id: a key of the registry, or any string before the app has notification files. */
export type NotificationId = Extract<keyof RegisteredNotifications, string>;

type NotificationOf<TId extends NotificationId> = RegisteredNotifications[TId] extends AnyNotification
  ? RegisteredNotifications[TId]
  : AnyNotification;
/** What `notify` takes as `data` for a notification. */
export type NotificationInput<TId extends NotificationId> =
  NotificationOf<TId> extends Notification<string, infer TInput, any> ? TInput : never;
/** The validated data a notification's `content` and views draw. */
export type NotificationData<TId extends NotificationId> =
  NotificationOf<TId> extends Notification<string, any, infer TData> ? TData : never;

export type NotifyOptions<TId extends NotificationId> = NotificationTiming & {
  /** The `*.notification.tsx` file's id. */
  from: TId;
  data: NotificationInput<TId>;
};

/** A notification file by id, from `getNotification`. */
export interface NotificationHandle<TInput> {
  readonly id: string;
  /** Shows the notification for `data`, now or at `trigger`, and resolves to its id. */
  show(data: TInput, options?: NotificationTiming): Promise<string>;
}

/** The native call `notify` makes, swappable in tests. */
export type NotificationScheduler = (request: NativeNotificationRequest) => Promise<string>;

const notifications = new Map<string, AnyNotification>();
let scheduler: NotificationScheduler = scheduleRequest;

/** Registers the app's notifications; the generated registry calls it as the bundle starts. */
export function registerNotifications(next: Readonly<Record<string, AnyNotification>>): void {
  for (const [id, notification] of Object.entries(next)) notifications.set(id, notification);
}

/** Replaces the native call, for tests; undefined restores it. */
export function setNotificationScheduler(next: NotificationScheduler | undefined): void {
  scheduler = next ?? scheduleRequest;
}

function find(id: string): AnyNotification {
  const notification = notifications.get(id);
  if (notification !== undefined) return notification;
  const known = [...notifications.keys()];
  throw new Error(
    `flyck: no notification "${id}". ${known.length === 0 ? "The app has no *.notification.tsx files, or @flyck/notifications/plugin is not in app.json." : `The app's notifications are ${known.join(", ")}.`}`,
  );
}

/** The native request `notify` sends for a notification file and its data. */
export async function notificationRequest(
  notification: AnyNotification,
  input: unknown,
  timing: NotificationTiming = {},
): Promise<NativeNotificationRequest> {
  const data = notification.validate(input);
  const content = notification.content({ data });
  const view = notification.render(data, { light: getTheme("light"), dark: getTheme("dark") });
  return toRequest(
    { ...(content as ScheduleOptions<AnyRouter, string | undefined>), ...timing },
    {
      kind: notification.id,
      ...(view === undefined ? {} : { view: JSON.stringify(view) }),
    },
  );
}

/**
 * Shows the notification a `*.notification.tsx` file declares, for `data`, and resolves to its id.
 * Typed by the generated registry, so a wrong id or data shape is a type error. Its content is the
 * system's standard notification; a file with `expanded` adds a custom view drawn natively.
 *
 * ```ts
 * await notify({ from: "new-message", data: { chatId, from: "Maya", text: "Running late" } });
 * ```
 */
export async function notify<const TId extends NotificationId>(options: NotifyOptions<TId>): Promise<string> {
  const { from, data, ...timing } = options;
  return scheduler(await notificationRequest(find(from), data, timing));
}

/** A notification file by id, outside React: in tasks, push handlers and stores. */
export function getNotification<const TId extends NotificationId>(id: TId): NotificationHandle<NotificationInput<TId>> {
  return {
    id,
    show: async (data, timing) => scheduler(await notificationRequest(find(id), data, timing)),
  };
}
