import { rootRouteId as ROOT_ROUTE_ID, type AnyRoute } from "@tanstack/router-core";
import { stripPrefix } from "../linking/linking";
import { toast } from "../ui/toast/index";

/**
 * How a notification that arrives while the app is in the foreground is shown: not at all, as the
 * system banner, or as an in-app toast whose tap opens it like a notification tap.
 */
export type ForegroundPresentation = "none" | "banner" | "toast";

/** A notification arriving while the app is in the foreground, waiting for the app to say how to show it. */
export interface ForegroundNotification {
  /** Identifies this arrival in the answer to the native side. */
  requestId: string;
  notificationId: string;
  title?: string;
  body?: string;
  /** The URL a tap opens. */
  url?: string;
  /** The payload's custom data, such as a push's keys beside `aps` or an FCM data message. */
  data: Record<string, unknown>;
}

/** The user chose a notification's action button, or sent a reply. */
export interface NotificationActionEvent {
  notificationId: string;
  actionId: string;
  /** The reply text of an action with `textInput`. */
  text?: string;
  url?: string;
  data: Record<string, unknown>;
}

/** The native side of notification routing: foreground arrivals and action responses. */
export interface NotificationEvents {
  subscribeForeground(listener: (notification: ForegroundNotification) => void): () => void;
  /** Tells the native side how to show the foreground arrival `requestId`: as a banner, or not. */
  present(requestId: string, presentation: "none" | "banner"): void;
  subscribeActions(listener: (event: NotificationActionEvent) => void): () => void;
}

/** What a route's `notification.foreground` receives. */
export interface NotificationForegroundArgs<TParams = Record<string, string>> {
  /** The notification's custom data. */
  data: Record<string, any>;
  /** The params of the route the user is looking at. */
  params: TParams;
  notification: { id: string; title?: string; body?: string; url?: string };
}

/** What a route's `notification.onAction` receives. */
export interface NotificationActionArgs<TParams = Record<string, string>> {
  /** The id of the action the user chose. */
  action: string;
  /** The reply text, for an action with `textInput`. */
  text?: string;
  data: Record<string, any>;
  /** The params the notification's URL gives this route. */
  params: TParams;
  notificationId: string;
  url?: string;
}

/**
 * A route's `notification` option. `foreground` is asked about a notification that arrives while
 * this route is the one on screen; `onAction` hears action buttons and replies on notifications
 * whose URL opens this route. The nearest route that sets one wins; `__root`'s is the default.
 */
export interface NotificationRouteOptions<TParams = Record<string, string>> {
  foreground?: (args: NotificationForegroundArgs<TParams>) => ForegroundPresentation;
  onAction?: (args: NotificationActionArgs<TParams>) => void | Promise<void>;
}

let events: NotificationEvents | undefined;

/** Installs the native notification events; nitro-router/entry does this before the app's router is created. */
export function setNotificationEvents(next: NotificationEvents | undefined) {
  events = next;
}

/** The router surface notification routing reads. */
interface RoutingRouter {
  state: { matches: readonly RouteMatchLike[] };
  routesById: Record<string, AnyRoute>;
  linkingPrefixes: readonly string[];
  matchRoutes(pathname: string, search?: object): RouteMatchLike[];
  openUrl(url: string, options: { source: string }): Promise<boolean>;
}

type Key = keyof NotificationRouteOptions;

interface RouteMatchLike {
  routeId: string;
  params: Record<string, string>;
}

/**
 * The nearest of `matches`, deepest first, whose route sets `notification[key]`. `__root` is the
 * default even before the first load has matched anything.
 */
function nearest<K extends Key>(router: RoutingRouter, matches: readonly RouteMatchLike[], key: K) {
  const handlerOf = (routeId: string) =>
    (router.routesById[routeId]?.options as { notification?: NotificationRouteOptions } | undefined)?.notification?.[
      key
    ] as NotificationRouteOptions[K];
  for (let index = matches.length - 1; index >= 0; index--) {
    const handler = handlerOf(matches[index]!.routeId);
    if (handler !== undefined) return { handler, params: matches[index]!.params };
  }
  const handler = handlerOf(ROOT_ROUTE_ID);
  return handler === undefined ? undefined : { handler, params: {} };
}

function foregroundOf(router: RoutingRouter, notification: ForegroundNotification): ForegroundPresentation {
  const found = nearest(router, router.state.matches, "foreground");
  if (found === undefined) return "banner";
  try {
    const presentation = found.handler({
      data: notification.data,
      params: found.params,
      notification: {
        id: notification.notificationId,
        title: notification.title,
        body: notification.body,
        url: notification.url,
      },
    });
    return presentation === "none" || presentation === "toast" ? presentation : "banner";
  } catch (error) {
    console.error("nitro-router: a route's notification.foreground threw; showing a banner.", error);
    return "banner";
  }
}

/** The matches of the route a notification's URL opens; none when it has no app URL, which leaves `__root`. */
function targetMatches(router: RoutingRouter, url: string | undefined) {
  const path =
    url === undefined ? undefined : /^\/(?![/\\])/.test(url) ? url : stripPrefix(url, router.linkingPrefixes);
  if (path === undefined) return [];
  const { pathname } = new URL(path, "nitro://app");
  return router.matchRoutes(pathname, {});
}

async function act(router: RoutingRouter, event: NotificationActionEvent) {
  const found = nearest(router, targetMatches(router, event.url), "onAction");
  if (found === undefined) return;
  try {
    await found.handler({
      action: event.actionId,
      ...(event.text === undefined ? {} : { text: event.text }),
      data: event.data,
      params: found.params,
      notificationId: event.notificationId,
      ...(event.url === undefined ? {} : { url: event.url }),
    });
  } catch (error) {
    console.error("nitro-router: a route's notification.onAction threw.", error);
  }
}

/**
 * Answers foreground arrivals from the focused route's `notification.foreground` and hands action
 * responses to `onAction`. Taps need nothing here: the native side queues them with the launch
 * URLs, so they reach `router.openUrl` with `source: 'notification'`. Returns a function that stops it.
 */
export function connectNotificationRouting(router: RoutingRouter): () => void {
  const native = events;
  if (native === undefined) return () => {};
  const stopForeground = native.subscribeForeground((notification) => {
    const presentation = foregroundOf(router, notification);
    native.present(notification.requestId, presentation === "banner" ? "banner" : "none");
    if (presentation === "toast") {
      const { url } = notification;
      toast({
        title: notification.title ?? "",
        ...(notification.body === undefined ? {} : { description: notification.body }),
        ...(url === undefined ? {} : { onPress: () => void router.openUrl(url, { source: "notification" }) }),
      } as never);
    }
  });
  const stopActions = native.subscribeActions((event) => void act(router, event));
  return () => {
    stopForeground();
    stopActions();
  };
}

/** Hands an action response to the target route's `onAction`, as a native response would. */
export const handleNotificationAction = (router: RoutingRouter, event: NotificationActionEvent) => act(router, event);
