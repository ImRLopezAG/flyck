import { rootRouteId as ROOT_ROUTE_ID, type AnyRoute } from "@tanstack/router-core";
import { focusedWindowOf } from "flyck/kit";
import { toast } from "flyck/kit";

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
  /** The conversation of a message notification. */
  conversationId?: string;
}

/** The user chose a notification's action button, or sent a reply. */
export interface NotificationActionEvent {
  notificationId: string;
  actionId: string;
  /** The reply text of an action with `textInput`. */
  text?: string;
  url?: string;
  data: Record<string, unknown>;
  /** The conversation of a message notification. */
  conversationId?: string;
}

/** The native side of notification routing: foreground arrivals and action responses. */
export interface NotificationEvents {
  subscribeForeground(listener: (notification: ForegroundNotification) => void): () => void;
  /** Tells the native side how to show the foreground arrival `requestId`: as a banner, or not. */
  present(requestId: string, presentation: "none" | "banner"): void;
  subscribeActions(listener: (event: NotificationActionEvent) => void): () => void;
  /**
   * The app finished handling a reply: a conversation notification shows `text` as the user's
   * message, or stays as it was when the reply was not handled.
   */
  finishReply?(notificationId: string, text: string | undefined): void;
}

/** What a route's `notification.foreground` receives. */
export interface NotificationForegroundArgs<TParams = Record<string, string>> {
  /** The notification's custom data. */
  data: Record<string, any>;
  /** The params of the route the user is looking at. */
  params: TParams;
  notification: { id: string; title?: string; body?: string; url?: string; conversationId?: string };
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
  /** The conversation of a message notification. */
  conversationId?: string;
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
/** The connected routers, in the order they connected; one of them owns each native event. */
const routers: RoutingRouter[] = [];
let stopNative: (() => void) | undefined;
/** Actions run one at a time, in the order they arrived. */
let actions: Promise<void> = Promise.resolve();

/** Installs the native notification events; flyck/entry does this before the app's router is created. */
export function setNotificationEvents(next: NotificationEvents | undefined) {
  stopNative?.();
  stopNative = undefined;
  routers.length = 0;
  events = next;
}

/** The router surface notification routing reads. */
interface RoutingRouter {
  state: { matches: readonly RouteMatchLike[] };
  routesById: Record<string, AnyRoute>;
  windowId: string;
  options: { context?: object };
  matchRoutes(pathname: string, search?: object): RouteMatchLike[];
  buildLocation(options: { to: string; state?: object }): object;
  navigate(options: object): Promise<void>;
  /** The app href `openUrl` would open for a URL, or undefined when it would refuse it. */
  resolveIncomingUrl(url: string): string | undefined;
  openUrl(url: string, options: { source: string }): Promise<boolean>;
}

type Key = keyof NotificationRouteOptions;

interface RouteMatchLike {
  routeId: string;
  params: Record<string, string>;
  search?: Record<string, unknown>;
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
        ...(notification.conversationId === undefined ? {} : { conversationId: notification.conversationId }),
      },
    });
    return presentation === "none" || presentation === "toast" ? presentation : "banner";
  } catch (error) {
    console.error("flyck: a route's notification.foreground threw; showing a banner.", error);
    return "banner";
  }
}

/**
 * The matches of the route a notification's URL opens, under the same URL policy as a tap:
 * prefixes, `linking.filter`, `rewrite` and the route's `linking`. Only `__root` for an action
 * without a URL; undefined when the policy refuses the URL.
 */
function targetMatches(router: RoutingRouter, url: string | undefined): RouteMatchLike[] | undefined {
  if (url === undefined) return [{ routeId: ROOT_ROUTE_ID, params: {} }];
  const href = router.resolveIncomingUrl(url);
  if (href === undefined) return undefined;
  const { pathname, searchParams } = new URL(href, "nitro://app");
  return router.matchRoutes(pathname, Object.fromEntries(searchParams));
}

type BeforeLoad = (args: Record<string, unknown>) => unknown;

/**
 * Whether the target's guards let the user in: each matched route's `beforeLoad`, which carries
 * its middleware such as `requireAuth`, runs parent to child as a navigation there would, with
 * `source: 'notification'`. A redirect, a not-found or an error refuses.
 */
async function authorized(router: RoutingRouter, matches: readonly RouteMatchLike[], href: string) {
  const location = router.buildLocation({ to: href, state: { source: "notification" } });
  let context: object = { ...router.options.context };
  try {
    for (const match of matches) {
      const beforeLoad = (router.routesById[match.routeId]?.options as { beforeLoad?: BeforeLoad } | undefined)
        ?.beforeLoad;
      if (beforeLoad === undefined) continue;
      const added = await beforeLoad({
        context,
        location,
        params: match.params,
        search: match.search ?? {},
        cause: "enter",
        preload: false,
        matches,
        abortController: new AbortController(),
        navigate: (options: object) => router.navigate(options),
        buildLocation: (options: { to: string }) => router.buildLocation(options),
      });
      if (typeof added === "object" && added !== null) context = { ...context, ...added };
    }
    return true;
  } catch {
    return false;
  }
}

/** Runs the target route's `onAction`; resolves to whether it ran without throwing. */
async function handle(router: RoutingRouter, event: NotificationActionEvent): Promise<boolean> {
  const matches = targetMatches(router, event.url);
  if (matches === undefined) return false;
  const found = nearest(router, matches, "onAction");
  if (found === undefined) return false;
  const href = event.url === undefined ? "/" : router.resolveIncomingUrl(event.url)!;
  if (!(await authorized(router, matches, href))) return false;
  try {
    await found.handler({
      action: event.actionId,
      ...(event.text === undefined ? {} : { text: event.text }),
      data: event.data,
      params: found.params,
      notificationId: event.notificationId,
      ...(event.url === undefined ? {} : { url: event.url }),
      ...(event.conversationId === undefined ? {} : { conversationId: event.conversationId }),
    });
    return true;
  } catch (error) {
    console.error("flyck: a route's notification.onAction threw.", error);
    return false;
  }
}

/**
 * Hands the event to `onAction`. After a reply, the native side hears whether it was handled: a
 * conversation notification then shows the reply as the user's message (or stays as it was),
 * which also ends Android's reply spinner.
 */
async function act(router: RoutingRouter, event: NotificationActionEvent) {
  let handled = false;
  try {
    handled = await handle(router, event);
  } finally {
    if (event.text !== undefined) events?.finishReply?.(event.notificationId, handled ? event.text : undefined);
  }
}

/** What showing a foreground arrival did: its presentation, and for a toast, the toast and its tap. */
export interface ForegroundDelivery {
  presentation: ForegroundPresentation;
  /** The toast's id, for `toast.dismiss`, when the presentation is `toast`. */
  toastId?: string;
  /** What a tap on the toast runs: opens the URL as a notification tap. Only for a toast with a URL. */
  open?: () => Promise<boolean>;
}

function showToast(
  router: RoutingRouter,
  notification: ForegroundNotification,
): Omit<ForegroundDelivery, "presentation"> {
  const { url } = notification;
  const open = url === undefined ? undefined : () => router.openUrl(url, { source: "notification" });
  const toastId = toast({
    title: notification.title ?? "",
    ...(notification.body === undefined ? {} : { description: notification.body }),
    ...(open === undefined ? {} : { onPress: () => void open() }),
  } as never);
  return { toastId, ...(open === undefined ? {} : { open }) };
}

function present(native: NotificationEvents, router: RoutingRouter, notification: ForegroundNotification) {
  const presentation = foregroundOf(router, notification);
  native.present(notification.requestId, presentation === "banner" ? "banner" : "none");
  if (presentation === "toast") showToast(router, notification);
}

/**
 * Decides how `notification` shows on `router`'s focused route, as a foreground arrival would, and
 * shows the toast when the route asks for one. The native banner is the caller's to show.
 */
export function deliverForegroundNotification(
  router: RoutingRouter,
  notification: ForegroundNotification,
): ForegroundDelivery {
  const presentation = foregroundOf(router, notification);
  return presentation === "toast" ? { presentation, ...showToast(router, notification) } : { presentation };
}

/** How long one action may hold the queue before later actions run anyway. */
export const ACTION_TIMEOUT_MS = 30_000;

/**
 * Never rejects and resolves after at most ACTION_TIMEOUT_MS, so one failing or hung action
 * (a malformed payload URL, a stuck guard) can't wedge every later notification action.
 */
function settled(action: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      console.error("flyck: a notification action took too long; handling the next one.");
      resolve();
    }, ACTION_TIMEOUT_MS);
  });
  return Promise.race([
    action.catch((error: unknown) => console.error("flyck: a notification action failed.", error)),
    timeout,
  ]).finally(() => clearTimeout(timer));
}

/** The router of the window taking input, which alone answers each native event. */
function owner(): RoutingRouter | undefined {
  const windowId = focusedWindowOf(routers.map((router) => router.windowId));
  return routers.find((router) => router.windowId === windowId);
}

/**
 * Answers foreground arrivals from the focused route's `notification.foreground` and hands action
 * responses to `onAction`. With several windows, the window taking input answers each event, so
 * an action runs once and a banner follows the screen the user is looking at. Taps need nothing
 * here: the native side queues them with the launch URLs, so they reach `router.openUrl` with
 * `source: 'notification'`. Returns a function that stops it.
 */
export function connectNotificationRouting(router: RoutingRouter): () => void {
  const native = events;
  if (native === undefined) return () => {};
  routers.push(router);
  if (stopNative === undefined) {
    const stopForeground = native.subscribeForeground((notification) => {
      const target = owner();
      if (target !== undefined) present(native, target, notification);
    });
    const stopActions = native.subscribeActions((event) => {
      const target = owner();
      if (target !== undefined) actions = actions.then(() => settled(act(target, event)));
    });
    stopNative = () => {
      stopForeground();
      stopActions();
    };
  }
  return () => {
    const index = routers.indexOf(router);
    if (index === -1) return;
    routers.splice(index, 1);
    if (routers.length === 0 && events === native) {
      stopNative?.();
      stopNative = undefined;
    }
  };
}

/** Hands an action response to the target route's `onAction`, as a native response would. */
export const handleNotificationAction = (router: RoutingRouter, event: NotificationActionEvent) => act(router, event);
