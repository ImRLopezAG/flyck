import { loadHybrid } from "./hybrid";
import type { Notifications } from "./specs/Notifications.nitro";
// notifications-routing — begin
import type { NotificationEvents } from "./routing";
// notifications-routing — end

let module: Notifications | null | undefined;

/** flyck's native notifications module, or undefined when the app's native project lacks it. */
export function nativeNotifications(): Notifications | undefined {
  if (module === undefined) {
    module =
      loadHybrid<Notifications>("Notifications", (error) => {
        if (process.env.NODE_ENV !== "production") {
          console.warn("flyck: the native module is missing, so notifications are off. Run nitro-ui prepare.", error);
        }
      }) ?? null;
  }
  return module ?? undefined;
}

// notifications-routing — begin
/** A payload's JSON data as an object; `{}` when it is not a JSON object. */
function parseData(json: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(json);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** Notification routing's events from the native module, or undefined without it. */
export function createNativeNotificationEvents(): NotificationEvents | undefined {
  const native = nativeNotifications();
  if (native === undefined) return undefined;
  return {
    subscribeForeground(listener) {
      const subscription = native.addForegroundListener(({ data, ...notification }) =>
        listener({ ...notification, data: parseData(data) }),
      );
      return () => subscription.remove();
    },
    present: (requestId, presentation) => native.presentForeground(requestId, presentation),
    subscribeActions(listener) {
      const subscription = native.addResponseListener(({ data, ...response }) =>
        listener({ ...response, data: parseData(data) }),
      );
      return () => subscription.remove();
    },
    finishReply: (notificationId, text) => native.finishReply(notificationId, text),
  };
}
// notifications-routing — end
