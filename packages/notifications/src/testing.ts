import { renderRouter, type RenderRouterOptions, type RenderedRouter } from "@flyck/testing";
import { extensionRegistry, toast } from "flyck/kit";
import type { ForegroundDelivery, ForegroundNotification, ForegroundPresentation } from "./routing";

/** An action button or reply on the tapped notification. */
export interface SimulatedNotificationAction {
  /** The action's id. */
  action: string;
  /** The reply text, for an action with `textInput`. */
  text?: string;
  data?: Record<string, unknown>;
  notificationId?: string;
}

/**
 * Taps a notification whose payload `url` is `url`, as the native side delivers it: it reaches
 * `router.openUrl` with `source: 'notification'`, so the linking prefixes, rewrites, middleware
 * and stack building apply, and the call waits until router and native agree. With `action`, the
 * user chose an action button or sent a reply instead, which goes to the target route's
 * `notification.onAction` only when the URL passes the same linking policy as a tap and the
 * target's middleware lets the user in; otherwise the action is dropped. Resolves to whether the
 * tap opened the URL.
 *
 * Given render options instead of a rendered app, the tap launches the app (a cold start): the
 * URL is the native launch URL, the first screen is its target or wherever middleware sends it,
 * and the launched app is returned.
 */
export function simulateNotificationTap(
  app: RenderedRouter,
  url: string,
  action?: SimulatedNotificationAction,
): Promise<boolean>;
export function simulateNotificationTap(options: RenderRouterOptions, url: string): Promise<RenderedRouter>;
export async function simulateNotificationTap(
  target: RenderedRouter | RenderRouterOptions,
  url: string,
  action?: SimulatedNotificationAction,
): Promise<boolean | RenderedRouter> {
  if (!("router" in target)) return renderRouter({ ...target, incomingUrl: { url, source: "notification" } });
  if (action === undefined) return target.openUrl(url, { source: "notification" });
  await extensionRegistry.service<(router: unknown, event: unknown) => Promise<void>>("notificationAction")?.(
    target.router,
    {
      notificationId: action.notificationId ?? "simulated",
      actionId: action.action,
      ...(action.text === undefined ? {} : { text: action.text }),
      url,
      data: action.data ?? {},
    },
  );
  return false;
}

/** A notification arriving while the app is in the foreground. */
export interface SimulatedForegroundNotification {
  title?: string;
  body?: string;
  /** The URL a tap on its toast opens. */
  url?: string;
  /** The payload's custom data, which `notification.foreground` receives. */
  data?: Record<string, unknown>;
  notificationId?: string;
  conversationId?: string;
}

/** How a simulated foreground arrival was shown. */
export interface SimulatedForegroundDelivery {
  /**
   * What the focused route's `notification.foreground` chose. `banner` stands for the system
   * banner, which only the native side draws; it is also the choice when no route sets
   * `foreground` or it throws.
   */
  presentation: ForegroundPresentation;
  /**
   * Taps the toast as the user would: its URL opens through `router.openUrl` with
   * `source: 'notification'`. Resolves to whether the URL opened, and to false without a toast or
   * a URL. The toast stays queued; `dismiss` removes it.
   */
  tapToast(): Promise<boolean>;
  /** Removes the toast, if one was shown. Safe to call more than once. */
  dismiss(): void;
}

let arrivals = 0;

/**
 * Delivers a notification to a running app as a foreground arrival, through the same route
 * handling as the native one: the focused route's `notification.foreground` (the nearest route
 * that sets one, else `__root`'s) decides, a missing or throwing handler falls back to `banner`,
 * and `toast` shows an in-app toast whose tap opens the URL. Needs `@flyck/notifications/register`
 * loaded, as the app's entry does. Dismiss a shown toast when the test ends.
 */
export async function simulateForegroundNotification(
  app: RenderedRouter,
  notification: SimulatedForegroundNotification = {},
): Promise<SimulatedForegroundDelivery> {
  const deliver =
    extensionRegistry.service<(router: unknown, notification: ForegroundNotification) => ForegroundDelivery>(
      "notificationForeground",
    );
  if (deliver === undefined) {
    throw new Error("flyck: simulateForegroundNotification needs @flyck/notifications/register imported first.");
  }
  arrivals += 1;
  const { data, notificationId, ...rest } = notification;
  const delivery = deliver(app.router, {
    ...rest,
    requestId: `simulated-${arrivals}`,
    notificationId: notificationId ?? `simulated-${arrivals}`,
    data: data ?? {},
  });
  let toastId = delivery.toastId;
  return {
    presentation: delivery.presentation,
    tapToast: async () => (delivery.open === undefined ? false : delivery.open()),
    dismiss: () => {
      if (toastId !== undefined) toast.dismiss(toastId);
      toastId = undefined;
    },
  };
}
