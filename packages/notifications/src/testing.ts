import { renderRouter, type RenderRouterOptions, type RenderedRouter } from "@flyck/testing";
import { extensionRegistry } from "flyck/kit";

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
