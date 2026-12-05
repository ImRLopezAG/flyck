import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createMiddleware } from "../middleware/createMiddleware";
import { redirect } from "../middleware/redirect";
import { createRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { setIncomingUrlSource, type IncomingUrl, type IncomingUrlSource } from "../linking/linking";
import {
  setNotificationEvents,
  type ForegroundNotification,
  type NotificationActionEvent,
  type NotificationEvents,
} from "./routing";
import { toastQueue } from "../ui/toast/index";

const settle = (ms = 30) => new Promise<void>((resolve) => setTimeout(resolve, ms));

afterEach(() => {
  setIncomingUrlSource(undefined);
  setNotificationEvents(undefined);
});

/** A native URL source whose launch URL and later URLs the test controls. */
function nativeUrls(launch?: IncomingUrl) {
  let listener: ((incoming: IncomingUrl) => void) | undefined;
  let initial = launch;
  const source: IncomingUrlSource = {
    takeInitialUrl: () => {
      const taken = initial;
      initial = undefined;
      return taken;
    },
    subscribe: (next) => {
      listener = next;
      return () => (listener = undefined);
    },
  };
  return { source, send: (incoming: IncomingUrl) => listener?.(incoming) };
}

/** Native notification events: foreground arrivals and action responses, with the answers JS gives. */
function nativeEvents() {
  let foreground: ((notification: ForegroundNotification) => void) | undefined;
  let action: ((event: NotificationActionEvent) => void) | undefined;
  const presented: [string, string][] = [];
  const events: NotificationEvents = {
    subscribeForeground: (listener) => {
      foreground = listener;
      return () => (foreground = undefined);
    },
    present: (requestId, presentation) => presented.push([requestId, presentation]),
    subscribeActions: (listener) => {
      action = listener;
      return () => (action = undefined);
    },
  };
  return {
    events,
    presented,
    arrive: (notification: Partial<ForegroundNotification> & { requestId: string }) =>
      foreground?.({ notificationId: notification.requestId, data: {}, ...notification }),
    respond: (event: NotificationActionEvent) => action?.(event),
    listening: () => foreground !== undefined && action !== undefined,
  };
}

/** `__root` → `_tabs` → Chats (`/chats`, `/chats/$id`) and Notes (`/notes`, `/notes/$id`) tabs, with `/login` and an auth guard on the tabs. */
function chatApp(options: { rootNotification?: object; chatNotification?: object; signedIn?: boolean } = {}) {
  const session = { signedIn: options.signedIn ?? true };
  const seen: unknown[] = [];
  const guard = createMiddleware().handler(({ next, location }) => {
    seen.push(location.state.source);
    if (!session.signedIn) throw redirect({ to: "/login" } as never);
    return next();
  });
  const noteLoader = vi.fn(() => ({}));
  const root = createRootRoute({ notification: options.rootNotification } as never);
  const login = createRoute({ getParentRoute: () => root, path: "login" } as never);
  const tabs = createRoute({
    getParentRoute: () => root,
    id: "_tabs",
    navigator: "tabs",
    middleware: [guard],
  } as never);
  const chatsTab = createRoute({ getParentRoute: () => tabs, path: "chats" } as never);
  const chats = createRoute({ getParentRoute: () => chatsTab, path: "/" } as never);
  const chat = createRoute({
    getParentRoute: () => chatsTab,
    path: "$id",
    notification: options.chatNotification,
  } as never);
  const notesTab = createRoute({ getParentRoute: () => tabs, path: "notes" } as never);
  const notes = createRoute({ getParentRoute: () => notesTab, path: "/" } as never);
  const note = createRoute({ getParentRoute: () => notesTab, path: "$id", loader: noteLoader } as never);
  const routeTree = root.addChildren([
    login,
    tabs.addChildren([chatsTab.addChildren([chats, chat]), notesTab.addChildren([notes, note])]),
  ]);
  const router = createRouter({ routeTree, initialHref: "/chats", linking: { prefixes: ["myapp://"] } } as never);
  const hrefs = (outlet: string) => router.outlets.snapshot().outlets[outlet]?.map((entry) => entry.href) ?? [];
  return { router, session, seen, noteLoader, hrefs };
}

describe("notification taps", () => {
  it("a tap while running opens the Notes tab with /notes beneath /notes/42, as source notification", async () => {
    const urls = nativeUrls();
    setIncomingUrlSource(urls.source, ["myapp://"]);
    const { router, hrefs, seen } = chatApp();
    await router.launched;
    urls.send({ url: "/notes/42", source: "notification" });
    await settle();
    expect(router.state.location.pathname).toBe("/notes/42");
    expect(router.state.location.state.source).toBe("notification");
    expect(router.outlets.snapshot().focused).toBe("/_tabs/notes");
    expect(hrefs("/_tabs/notes")).toEqual(["/notes", "/notes/42"]);
    expect(seen.at(-1)).toBe("notification");
  });

  it("a launch tap on a killed app while signed out shows login first, and no protected screen loads", async () => {
    const urls = nativeUrls({ url: "myapp://notes/42", source: "notification" });
    setIncomingUrlSource(urls.source, ["myapp://"]);
    const { router, seen, noteLoader } = chatApp({ signedIn: false });
    await router.launched;
    await settle();
    expect(router.state.location.pathname).toBe("/login");
    expect(seen).toContain("notification");
    expect(noteLoader).not.toHaveBeenCalled();
  });
});

describe("foreground notifications", () => {
  const chatForeground = {
    foreground: ({ data, params }: { data: { chatId?: string }; params: { id: string } }) =>
      data.chatId === params.id ? "none" : "banner",
  };

  it("the focused route's foreground hides a push for the open chat and shows one for another", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    const { router } = chatApp({ chatNotification: chatForeground });
    await router.launched;
    await router.navigate({ to: "/chats/7" } as never);
    native.arrive({ requestId: "a", data: { chatId: "7" } });
    await router.navigate({ to: "/chats/8" } as never);
    native.arrive({ requestId: "b", data: { chatId: "7" } });
    expect(native.presented).toEqual([
      ["a", "none"],
      ["b", "banner"],
    ]);
  });

  it("falls back to __root's notification, then to a banner", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    const { router } = chatApp({ rootNotification: { foreground: () => "none" }, chatNotification: chatForeground });
    await router.launched;
    native.arrive({ requestId: "root" });
    router.disconnect();

    const bare = chatApp();
    await bare.router.launched;
    native.arrive({ requestId: "default" });
    expect(native.presented).toEqual([
      ["root", "none"],
      ["default", "banner"],
    ]);
  });

  it("shows a banner when the route's foreground throws", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { router } = chatApp({
      rootNotification: {
        foreground: () => {
          throw new Error("broken");
        },
      },
    });
    await router.launched;
    native.arrive({ requestId: "x" });
    expect(native.presented).toEqual([["x", "banner"]]);
    spy.mockRestore();
  });

  it("stops answering once the router disconnects", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    const { router } = chatApp();
    await router.launched;
    expect(native.listening()).toBe(true);
    router.disconnect();
    expect(native.listening()).toBe(false);
  });
});

describe("foreground notifications as toasts", () => {
  it("'toast' shows the push as a toast instead of a banner, and a tap opens its URL as a notification", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    const { router } = chatApp({ rootNotification: { foreground: () => "toast" } });
    await router.launched;
    native.arrive({ requestId: "t", title: "Ana", body: "On my way", url: "myapp://notes/9" });
    expect(native.presented).toEqual([["t", "none"]]);
    const [shown] = toastQueue.visible();
    expect(shown?.toast).toMatchObject({ title: "Ana", description: "On my way" });
    shown!.toast.onPress!();
    await settle();
    expect(router.state.location.pathname).toBe("/notes/9");
    expect(router.state.location.state.source).toBe("notification");
    toastQueue.dismiss(shown!.id);
  });
});

describe("notification actions", () => {
  it("onAction of the notification's target route receives a reply action's text and params", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    const onAction = vi.fn();
    const rootAction = vi.fn();
    const { router } = chatApp({ chatNotification: { onAction }, rootNotification: { onAction: rootAction } });
    await router.launched;
    native.respond({
      notificationId: "n1",
      actionId: "reply",
      text: "On my way",
      url: "myapp://chats/7",
      data: { chatId: "7" },
    });
    await settle();
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "reply",
        text: "On my way",
        data: { chatId: "7" },
        params: { id: "7" },
        notificationId: "n1",
      }),
    );
    expect(rootAction).not.toHaveBeenCalled();
  });

  it("__root's onAction takes actions whose target sets none, or that carry no URL", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    const rootAction = vi.fn();
    const { router } = chatApp({ rootNotification: { onAction: rootAction } });
    await router.launched;
    native.respond({ notificationId: "n2", actionId: "archive", url: "/notes/3", data: {} });
    native.respond({ notificationId: "n3", actionId: "mute", data: {} });
    await settle();
    expect(rootAction.mock.calls.map(([event]) => [event.action, event.params])).toEqual([
      ["archive", { id: "3" }],
      ["mute", {}],
    ]);
  });
});
