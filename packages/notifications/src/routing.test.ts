import "./register";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createMiddleware } from "flyck";
import { redirect } from "flyck";
import { createRouter } from "flyck";
import { createRootRoute, createRoute } from "flyck";
import { setIncomingUrlSource, type IncomingUrl, type IncomingUrlSource } from "flyck/kit";
import {
  setNotificationEvents,
  type ForegroundNotification,
  type NotificationActionEvent,
  type NotificationEvents,
} from "./routing";
import { toastQueue } from "flyck/kit";
import { reportAppState, resetAppStates } from "flyck/kit";

const settle = (ms = 30) => new Promise<void>((resolve) => setTimeout(resolve, ms));

afterEach(() => {
  setIncomingUrlSource(undefined);
  setNotificationEvents(undefined);
  resetAppStates();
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

/**
 * Native notification events, which reach every subscriber as the native modules broadcast
 * them, with the answers JS gives.
 */
function nativeEvents() {
  const foreground = new Set<(notification: ForegroundNotification) => void>();
  const action = new Set<(event: NotificationActionEvent) => void>();
  const presented: [string, string][] = [];
  const replies: [string, string | undefined][] = [];
  const events: NotificationEvents = {
    subscribeForeground: (listener) => {
      foreground.add(listener);
      return () => foreground.delete(listener);
    },
    present: (requestId, presentation) => presented.push([requestId, presentation]),
    subscribeActions: (listener) => {
      action.add(listener);
      return () => action.delete(listener);
    },
    finishReply: (notificationId, text) => replies.push([notificationId, text]),
  };
  return {
    events,
    presented,
    replies,
    arrive: (notification: Partial<ForegroundNotification> & { requestId: string }) => {
      for (const listener of foreground)
        listener({ notificationId: notification.requestId, data: {}, ...notification });
    },
    respond: (event: NotificationActionEvent) => {
      for (const listener of action) listener(event);
    },
    listening: () => foreground.size > 0 && action.size > 0,
  };
}

/** `__root` → `_tabs` → Chats (`/chats`, `/chats/$id`) and Notes (`/notes`, `/notes/$id`) tabs, with `/login` and an auth guard on the tabs. */
function chatApp(
  options: {
    rootNotification?: object;
    chatNotification?: object;
    signedIn?: boolean;
    chatLinking?: false;
    filter?: (url: string) => boolean;
    windowId?: string;
  } = {},
) {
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
    ...(options.chatLinking === undefined ? {} : { linking: options.chatLinking }),
  } as never);
  const notesTab = createRoute({ getParentRoute: () => tabs, path: "notes" } as never);
  const notes = createRoute({ getParentRoute: () => notesTab, path: "/" } as never);
  const note = createRoute({ getParentRoute: () => notesTab, path: "$id", loader: noteLoader } as never);
  const routeTree = root.addChildren([
    login,
    tabs.addChildren([chatsTab.addChildren([chats, chat]), notesTab.addChildren([notes, note])]),
  ]);
  const router = createRouter({
    routeTree,
    initialHref: "/chats",
    linking: { prefixes: ["myapp://"], ...(options.filter === undefined ? {} : { filter: options.filter }) },
    ...(options.windowId === undefined ? {} : { windowId: options.windowId }),
  } as never);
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

  it("tells the native side a reply was handled, with its text and conversation, once onAction finishes", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    let finish!: () => void;
    const onAction = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { router } = chatApp({ chatNotification: { onAction } });
    await router.launched;
    const event = { actionId: "reply", text: "Sure", url: "myapp://chats/7", data: {}, conversationId: "7" };
    native.respond({ ...event, notificationId: "conversation:7" });
    await settle();
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ conversationId: "7", text: "Sure" }));
    expect(native.replies).toEqual([]);
    finish();
    await settle();
    expect(native.replies).toEqual([["conversation:7", "Sure"]]);
  });

  it("reports a reply no route handled, or whose handler threw, without its text; other actions report nothing", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    const { router } = chatApp({
      chatNotification: {
        onAction: () => {
          throw new Error("offline");
        },
      },
    });
    await router.launched;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    native.respond({ notificationId: "a", actionId: "reply", text: "x", url: "myapp://chats/7", data: {} });
    native.respond({ notificationId: "b", actionId: "reply", text: "y", url: "/notes/3", data: {} });
    native.respond({ notificationId: "c", actionId: "archive", url: "myapp://chats/7", data: {} });
    await settle();
    error.mockRestore();
    expect(native.replies).toEqual([
      ["a", undefined],
      ["b", undefined],
    ]);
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

describe("notification actions under the URL policy and the target's guards", () => {
  const reply = (url: string): NotificationActionEvent => ({
    notificationId: "n",
    actionId: "reply",
    text: "hi",
    url,
    data: {},
  });

  it("drops a reply to a protected route while signed out, and runs it once signed in", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    const onAction = vi.fn();
    const rootAction = vi.fn();
    const { router, session } = chatApp({ chatNotification: { onAction }, rootNotification: { onAction: rootAction } });
    await router.launched;
    session.signedIn = false;
    native.respond(reply("myapp://chats/7"));
    await settle();
    expect(onAction).not.toHaveBeenCalled();
    expect(rootAction).not.toHaveBeenCalled();
    session.signedIn = true;
    native.respond(reply("myapp://chats/7"));
    await settle();
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("drops an action whose URL linking.filter rejects", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    const onAction = vi.fn();
    const rootAction = vi.fn();
    const { router } = chatApp({
      chatNotification: { onAction },
      rootNotification: { onAction: rootAction },
      filter: (url) => !url.includes("chats/7"),
    });
    await router.launched;
    native.respond(reply("myapp://chats/7"));
    native.respond(reply("myapp://chats/8"));
    await settle();
    expect(onAction.mock.calls.map(([event]) => event.params)).toEqual([{ id: "8" }]);
    expect(rootAction).not.toHaveBeenCalled();
  });

  it("keeps handling actions after one throws while resolving its URL", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    const onAction = vi.fn();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { router } = chatApp({
      chatNotification: { onAction },
      filter: (url) => {
        if (url.includes("chats/7")) throw new Error("malformed payload");
        return true;
      },
    });
    await router.launched;
    native.respond(reply("myapp://chats/7"));
    native.respond(reply("myapp://chats/8"));
    await settle();
    expect(onAction.mock.calls.map(([event]) => event.params)).toEqual([{ id: "8" }]);
    expect(error).toHaveBeenCalledWith("flyck: a notification action failed.", expect.any(Error));
    error.mockRestore();
  });

  it("drops a deep-link action to a route with linking: false, and one outside the prefixes", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    const onAction = vi.fn();
    const rootAction = vi.fn();
    const { router } = chatApp({
      chatNotification: { onAction },
      rootNotification: { onAction: rootAction },
      chatLinking: false,
    });
    await router.launched;
    native.respond(reply("myapp://chats/7"));
    native.respond(reply("https://evil.example/chats/7"));
    await settle();
    expect(onAction).not.toHaveBeenCalled();
    expect(rootAction).not.toHaveBeenCalled();
  });
});

describe("notifications with several windows", () => {
  it("one action runs once, in the window that was activated last", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    const onAction = vi.fn();
    const first = chatApp({ chatNotification: { onAction }, windowId: "first" });
    const second = chatApp({ chatNotification: { onAction }, windowId: "second" });
    await Promise.all([first.router.launched, second.router.launched]);
    reportAppState("first", "inactive");
    reportAppState("second", "active");
    native.respond({ notificationId: "n", actionId: "reply", text: "hi", url: "myapp://chats/7", data: {} });
    await settle();
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("only the active window's focused route decides a foreground arrival", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    const chatNotification = {
      foreground: ({ data, params }: { data: { chatId?: string }; params: { id: string } }) =>
        data.chatId === params.id ? "none" : "banner",
    };
    const first = chatApp({ chatNotification, windowId: "first" });
    const second = chatApp({ chatNotification, windowId: "second" });
    await Promise.all([first.router.launched, second.router.launched]);
    await first.router.navigate({ to: "/chats/7" } as never);
    await second.router.navigate({ to: "/chats/8" } as never);
    reportAppState("first", "inactive");
    reportAppState("second", "active");
    native.arrive({ requestId: "a", data: { chatId: "7" } });
    reportAppState("second", "inactive");
    reportAppState("first", "active");
    native.arrive({ requestId: "b", data: { chatId: "7" } });
    expect(native.presented).toEqual([
      ["a", "banner"],
      ["b", "none"],
    ]);
  });

  it("a closed window hands ownership to the one still open", async () => {
    const native = nativeEvents();
    setNotificationEvents(native.events);
    const onAction = vi.fn();
    const first = chatApp({ rootNotification: { onAction }, windowId: "first" });
    const second = chatApp({ rootNotification: { onAction }, windowId: "second" });
    await Promise.all([first.router.launched, second.router.launched]);
    reportAppState("second", "active");
    second.router.disconnect();
    expect(native.listening()).toBe(true);
    native.respond({ notificationId: "n", actionId: "mute", data: {} });
    await settle();
    expect(onAction).toHaveBeenCalledTimes(1);
    first.router.disconnect();
    expect(native.listening()).toBe(false);
  });
});
