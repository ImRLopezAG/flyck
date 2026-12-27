import "../../test/register";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { RouterContext } from "../router/context";
import { useCanGoBack } from "../router/hooks";
import { Matches } from "../router/Matches";
import { createMiddleware } from "../middleware/createMiddleware";
import { redirect } from "../middleware/redirect";
import { createRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import {
  INITIAL_URL_TIMEOUT_MS,
  setIncomingUrlSource,
  setSourceToken,
  stripPrefix,
  type IncomingUrl,
  type IncomingUrlSource,
  type RouterLinkingOptions,
} from "./linking";

const settle = (ms = 30) => new Promise<void>((resolve) => setTimeout(resolve, ms));

afterEach(() => setIncomingUrlSource(undefined));

/**
 * A root stack: `/` (home), `/login`, `/settings`, and under the auth-guarded `_authed` layout
 * the sibling `/notes` list and `/notes/$id` detail. `/compose` is a modal.
 */
function stackApp(options: { navigationFixes?: boolean; linking?: RouterLinkingOptions; rewrite?: object } = {}) {
  const session = { user: { id: "ada" } as { id: string } | null };
  const seen: { middleware: unknown[]; onEnter: unknown[] } = { middleware: [], onEnter: [] };
  const auth = createMiddleware().handler(({ next, location }) => {
    seen.middleware.push(location.state.source);
    if (session.user === null) throw redirect({ to: "/login" } as never);
    return next();
  });
  const notesLoader = vi.fn(() => ({ list: true }));
  const noteLoader = vi.fn(({ params }: { params: { id: string } }) => ({ id: params.id }));
  const root = createRootRoute({ notFoundComponent: () => createElement("span", null, "root not found") } as never);
  const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const login = createRoute({ getParentRoute: () => root, path: "login" } as never);
  const settings = createRoute({ getParentRoute: () => root, path: "settings" } as never);
  const compose = createRoute({ getParentRoute: () => root, path: "compose", presentation: "modal" } as never);
  const authed = createRoute({ getParentRoute: () => root, id: "_authed", middleware: [auth] } as never);
  const notes = createRoute({ getParentRoute: () => authed, path: "notes", loader: notesLoader } as never);
  let router: ReturnType<typeof createRouter> | undefined;
  const note = createRoute({
    getParentRoute: () => authed,
    path: "notes/$id",
    loader: noteLoader,
    onEnter: () => seen.onEnter.push(router!.state.location.state.source),
  } as never);
  const routeTree = root.addChildren([home, login, settings, compose, authed.addChildren([notes, note])]);
  router = createRouter({
    routeTree,
    navigationFixes: options.navigationFixes,
    linking: { prefixes: ["myapp://", "https://example.com"], ...options.linking },
    rewrite: options.rewrite,
  } as never);
  const hrefs = (outlet = "main") => router!.outlets.snapshot().outlets[outlet]!.map((entry) => entry.href);
  return { router, session, seen, notesLoader, noteLoader, hrefs };
}

/** `__root` → `_tabs` (tabs) → a Notes tab (`/notes` list, `/notes/$id`, a `/notes/new` modal) and a Settings tab. */
function tabsApp(options: { navigationFixes?: boolean; linking?: RouterLinkingOptions } = {}) {
  const root = createRootRoute({} as never);
  const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" } as never);
  const notesTab = createRoute({ getParentRoute: () => tabs, path: "notes" } as never);
  const notesIndex = createRoute({ getParentRoute: () => notesTab, path: "/" } as never);
  const note = createRoute({ getParentRoute: () => notesTab, path: "$id" } as never);
  const newNote = createRoute({ getParentRoute: () => notesTab, path: "new", presentation: "modal" } as never);
  const settingsTab = createRoute({ getParentRoute: () => tabs, path: "settings" } as never);
  const settingsIndex = createRoute({ getParentRoute: () => settingsTab, path: "/" } as never);
  const routeTree = root.addChildren([
    tabs.addChildren([notesTab.addChildren([notesIndex, note, newNote]), settingsTab.addChildren([settingsIndex])]),
  ]);
  const router = createRouter({
    routeTree,
    initialHref: "/settings",
    navigationFixes: options.navigationFixes,
    linking: { prefixes: ["myapp://"], ...options.linking },
  } as never);
  const snapshot = () => router.outlets.snapshot();
  const hrefs = (outlet: string) => snapshot().outlets[outlet]!.map((entry) => entry.href);
  return { router, snapshot, hrefs };
}

/** A native source whose launch URL and later URLs, with their sources, the test controls. */
function nativeSource(launchUrl?: string, launchSource = "link") {
  let listener: ((incoming: IncomingUrl) => void) | undefined;
  let initial = launchUrl === undefined ? undefined : { url: launchUrl, source: launchSource };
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
  return { source, send: (url: string, from = "link") => listener?.({ url, source: from }) };
}

describe("stripPrefix", () => {
  it("maps a custom scheme and a domain to app paths, on a boundary only", () => {
    const prefixes = ["myapp://", "https://example.com"];
    expect(stripPrefix("myapp://notes/42?x=1", prefixes)).toBe("/notes/42?x=1");
    expect(stripPrefix("MYAPP://notes", prefixes)).toBe("/notes");
    expect(stripPrefix("https://example.com/notes/42", prefixes)).toBe("/notes/42");
    expect(stripPrefix("https://example.com", prefixes)).toBe("/");
    expect(stripPrefix("https://example.com.evil.com/notes/42", prefixes)).toBeUndefined();
    expect(stripPrefix("https://evil.com/?https://example.com", prefixes)).toBeUndefined();
    expect(stripPrefix("otherapp://notes/42", prefixes)).toBeUndefined();
  });
});

describe("router.openUrl", () => {
  it("ignores a URL outside the linking prefixes", async () => {
    const { router } = stackApp();
    await router.launched;
    await router.navigate({ to: "/settings" } as never);
    expect(await router.openUrl("otherapp://notes/42")).toBe(false);
    expect(await router.openUrl("https://example.com.evil.com/notes/42")).toBe(false);
    expect(await router.openUrl("myapp:////evil.com/notes")).toBe(false);
    expect(router.state.location.pathname).toBe("/settings");
  });

  it("leaves the current screen unchanged when linking.filter returns false", async () => {
    const { router, hrefs } = stackApp({ linking: { filter: (url) => !url.includes("/auth/callback") } });
    await router.navigate({ to: "/settings" } as never);
    expect(await router.openUrl("myapp://auth/callback?code=1")).toBe(false);
    expect(router.state.location.pathname).toBe("/settings");
    expect(hrefs()).toEqual(["/", "/settings"]);
  });

  it("exposes source to middleware and onEnter through location state", async () => {
    const { router, seen } = stackApp();
    await router.openUrl("myapp://notes/42", { source: "notification" });
    await settle();
    expect(seen.middleware.at(-1)).toBe("notification");
    expect(seen.onEnter).toEqual(["notification"]);
  });

  it("maps an incoming URL through createRouter's rewrite before matching", async () => {
    const { router } = stackApp({
      rewrite: {
        input: ({ url }: { url: URL }) => {
          if (url.pathname.startsWith("/n/")) url.pathname = `/notes/${url.pathname.slice(3)}`;
          return url;
        },
      },
    });
    expect(await router.openUrl("myapp://n/42")).toBe(true);
    expect(router.state.location.pathname).toBe("/notes/42");
  });

  it("does not let a rewrite send a URL out of the app", async () => {
    const { router } = stackApp({ rewrite: { input: () => "https://evil.com/notes" } });
    await router.navigate({ to: "/settings" } as never);
    expect(await router.openUrl("myapp://notes/42")).toBe(false);
    expect(router.state.location.pathname).toBe("/settings");
  });

  it("renders __root's not-found screen for an unmatched deep link", async () => {
    const { router } = stackApp();
    await router.openUrl("myapp://nowhere/at/all");
    await settle();
    expect(router.state.location.pathname).toBe("/nowhere/at/all");
    // The screen the deep link pushed renders its committed matches below `__root`.
    const entry = router.outlets.snapshot().outlets.main!.at(-1)!;
    const screen = createElement(Matches, { matches: entry.matches as never, depth: 1 });
    expect(renderToString(createElement(RouterContext.Provider, { value: router }, screen))).toContain(
      "root not found",
    );
  });

  it("while on Settings, a deep link activates Notes with /notes beneath /notes/42, and back returns to /notes", async () => {
    const { router, snapshot, hrefs } = tabsApp({ navigationFixes: true });
    await settle();
    expect(snapshot().focused).toBe("/_tabs/settings");
    await router.openUrl("myapp://notes/42");
    expect(snapshot().focused).toBe("/_tabs/notes");
    expect(hrefs("/_tabs/notes")).toEqual(["/notes", "/notes/42"]);
    router.history.back();
    await settle();
    expect(router.state.location.pathname).toBe("/notes");
  });

  it("with the fixes on, a deep link rebuilds its own outlet to end at the target", async () => {
    const { router, hrefs } = tabsApp({ navigationFixes: true });
    await router.navigate({ to: "/notes/$id", params: { id: "7" } } as never);
    await router.openUrl("myapp://notes/42");
    expect(hrefs("/_tabs/notes")).toEqual(["/notes", "/notes/42"]);
  });

  it("with the fixes off, a deep link into the current outlet pushes the target", async () => {
    const { router, hrefs } = tabsApp();
    await router.navigate({ to: "/notes/$id", params: { id: "7" } } as never);
    await router.openUrl("myapp://notes/42");
    expect(hrefs("/_tabs/notes")).toEqual(["/notes", "/notes/7", "/notes/42"]);
  });

  it("with the fixes on, a deep link on the root stack puts its sibling index beneath the detail", async () => {
    const { router, hrefs } = stackApp({ navigationFixes: true });
    await router.navigate({ to: "/settings" } as never);
    await router.openUrl("myapp://notes/42");
    expect(hrefs()).toEqual(["/", "/notes", "/notes/42"]);
  });

  it("opens URLs the native source sends while running", async () => {
    const native = nativeSource();
    setIncomingUrlSource(native.source);
    const { router } = stackApp();
    await router.launched;
    native.send("myapp://settings");
    await settle();
    expect(router.state.location.pathname).toBe("/settings");
    expect(router.state.location.state.source).toBe("link");
  });

  it("opens a shortcut's app href the native source sends while running, with source shortcut", async () => {
    const native = nativeSource();
    setIncomingUrlSource(native.source);
    const { router } = stackApp();
    await router.launched;
    native.send("/notes/42", "shortcut");
    await settle();
    expect(router.state.location.pathname).toBe("/notes/42");
    expect(router.state.location.state.source).toBe("shortcut");
  });

  it("opens a deep link in other letter case in the tab its route is declared under", async () => {
    const { router, snapshot, hrefs } = tabsApp();
    await router.launched;
    await router.navigate({ to: "/notes" } as never);
    expect(await router.openUrl("myapp://Settings")).toBe(true);
    expect(snapshot().focused).toBe("/_tabs/settings");
    expect(hrefs("/_tabs/notes")).toEqual(["/notes"]);
  });

  it("does not open a protocol-relative href as an app path", async () => {
    const { router } = stackApp();
    await router.launched;
    expect(await router.openUrl("//evil.com/notes/42")).toBe(false);
  });
});

describe("incoming hrefs that collapse to a protocol-relative path", () => {
  it.each(["myapp://.//evil.com/x", "myapp://x/..//evil.com/x", "/.//evil.com/x"])(
    "refuses %s in openUrl and resolveIncomingUrl",
    async (url) => {
      const { router } = stackApp();
      await router.launched;
      await router.navigate({ to: "/settings" } as never);
      expect(router.resolveIncomingUrl(url)).toBeUndefined();
      expect(await router.openUrl(url)).toBe(false);
      expect(router.state.location.pathname).toBe("/settings");
    },
  );

  it("still resolves and opens a plain deep link", async () => {
    const { router } = stackApp();
    await router.launched;
    expect(router.resolveIncomingUrl("myapp://settings")).toBe("/settings");
    expect(await router.openUrl("myapp://settings")).toBe(true);
    expect(router.state.location.pathname).toBe("/settings");
  });
});

describe("widget and Live Activity taps", () => {
  afterEach(() => setSourceToken(undefined));

  it("takes the source from a marker carrying the install's token and leaves it out of the location", async () => {
    setSourceToken("t0ken");
    const native = nativeSource();
    setIncomingUrlSource(native.source);
    const { router } = stackApp();
    await router.launched;
    native.send("myapp://notes/42?tab=1&flyck-source=widget.t0ken");
    await settle();
    expect(router.state.location.href).toBe("/notes/42?tab=1");
    expect(router.state.location.state.source).toBe("widget");
  });

  it("does not let an outside URL claim a widget source without the token", async () => {
    setSourceToken("t0ken");
    const native = nativeSource();
    setIncomingUrlSource(native.source);
    const { router } = stackApp();
    await router.launched;
    native.send("myapp://notes/42?flyck-source=widget");
    await settle();
    expect(router.state.location.href).toBe("/notes/42");
    expect(router.state.location.state.source).toBe("link");
  });

  it("keeps an explicit source over a marker", async () => {
    setSourceToken("t0ken");
    const { router } = stackApp();
    await router.launched;
    await router.openUrl("myapp://notes/42?flyck-source=widget.t0ken", { source: "notification" });
    expect(router.state.location.state.source).toBe("notification");
  });
});

describe("cold start from a shortcut", () => {
  it("opens the shortcut's href at launch with source shortcut, visible to middleware", async () => {
    setIncomingUrlSource(nativeSource("/notes/42", "shortcut").source);
    const { router } = stackApp();
    await router.launched;
    await settle();
    expect(router.state.location.pathname).toBe("/notes/42");
    expect(router.state.location.state.source).toBe("shortcut");
  });
});

describe("cold start", () => {
  // followups — begin
  it("with the fixes off, a cold deep link opens the target over the start screen, and back returns to it", async () => {
    setIncomingUrlSource(nativeSource("myapp://notes/42").source);
    const { router, hrefs, notesLoader } = stackApp();
    const start = router.outlets.snapshot().outlets.main![0]!.nativeKey;
    await router.launched;
    await settle();
    expect(router.state.location.pathname).toBe("/notes/42");
    // The list is not built beneath; the start screen keeps its native key, so native only pushes.
    expect(hrefs()).toEqual(["/", "/notes/42"]);
    expect(router.outlets.snapshot().outlets.main![0]!.nativeKey).toBe(start);
    expect(router.history.canGoBack()).toBe(true);
    const Back = () => (useCanGoBack() ? "back" : "root");
    const render = () => renderToString(createElement(RouterContext.Provider, { value: router }, createElement(Back)));
    expect(render()).toBe("back");
    router.history.back();
    await settle();
    expect(router.state.location.pathname).toBe("/");
    expect(render()).toBe("root");
    expect(notesLoader).not.toHaveBeenCalled();
  });

  it("a cold deep link to a missing route keeps the way back to the start screen", async () => {
    setIncomingUrlSource(nativeSource("myapp://nowhere").source);
    const { router, hrefs } = stackApp();
    await router.launched;
    await settle();
    expect(hrefs()).toEqual(["/", "/nowhere"]);
    router.history.back();
    await settle();
    expect(router.state.location.pathname).toBe("/");
  });

  it("a cold deep link to the start screen's own href keeps its native key and has no way back", async () => {
    setIncomingUrlSource(nativeSource("myapp://").source);
    const { router, hrefs } = stackApp();
    const start = router.outlets.snapshot().outlets.main![0]!.nativeKey;
    await router.launched;
    await settle();
    expect(hrefs()).toEqual(["/"]);
    expect(router.outlets.snapshot().outlets.main![0]!.nativeKey).toBe(start);
    expect(router.history.canGoBack()).toBe(false);
  });

  it("a cold deep link to a root stack screen keeps the tabs beneath it", async () => {
    const root = createRootRoute({} as never);
    const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" } as never);
    const home = createRoute({ getParentRoute: () => tabs, path: "home" } as never);
    const homeIndex = createRoute({ getParentRoute: () => home, path: "/" } as never);
    const about = createRoute({ getParentRoute: () => root, path: "about" } as never);
    const routeTree = root.addChildren([tabs.addChildren([home.addChildren([homeIndex])]), about]);
    setIncomingUrlSource(nativeSource("myapp://about").source);
    const router = createRouter({ routeTree, initialHref: "/home", linking: { prefixes: ["myapp://"] } } as never);
    await router.launched;
    await settle();
    const main = router.outlets.snapshot().outlets.main!;
    expect(main.map((entry) => (entry.host === true ? "tabs" : entry.href))).toEqual(["tabs", "/about"]);
    router.history.back();
    await settle();
    expect(router.state.location.pathname).toBe("/home");
  });

  it("with the fixes off, a running deep link on the root stack does not put the list beneath the detail", async () => {
    const { router, hrefs } = stackApp();
    await router.navigate({ to: "/settings" } as never);
    await router.openUrl("myapp://notes/42");
    expect(hrefs()).toEqual(["/", "/settings", "/notes/42"]);
  });
  // followups — end

  it("with the fixes on, opens the native launch URL, with the list hydrated beneath the detail once it commits", async () => {
    setIncomingUrlSource(nativeSource("myapp://notes/42").source);
    const { router, hrefs, notesLoader } = stackApp({ navigationFixes: true });
    await router.launched;
    await settle();
    expect(router.state.location.pathname).toBe("/notes/42");
    expect(hrefs()).toEqual(["/", "/notes", "/notes/42"]);
    // The list beneath has not loaded; it loads when it is shown.
    expect(notesLoader).not.toHaveBeenCalled();
    router.history.back();
    await settle();
    expect(router.state.location.pathname).toBe("/notes");
    expect(notesLoader).toHaveBeenCalledTimes(1);
  });

  it("ignores both pending launch and queued links after disconnect", async () => {
    const native = nativeSource();
    setIncomingUrlSource(native.source);
    let finish!: (value: string) => void;
    const pending = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const filter = vi.fn(() => true);
    const { router } = stackApp({ linking: { getInitialUrl: () => pending, filter } });
    native.send("myapp://settings");
    router.disconnect();
    router.disconnect();
    finish("myapp://notes/1");
    await router.launched;
    expect(filter).not.toHaveBeenCalled();
  });

  it("opens the URL a getInitialUrl resolves after 200 ms", async () => {
    const getInitialUrl = () => new Promise<string>((resolve) => setTimeout(() => resolve("myapp://settings"), 200));
    const { router, hrefs } = stackApp({ navigationFixes: true, linking: { getInitialUrl } });
    await router.launched;
    await settle();
    expect(router.state.location.pathname).toBe("/settings");
    expect(hrefs()).toEqual(["/", "/settings"]);
  });

  it("falls back to the initial route when getInitialUrl never resolves, after the timeout", async () => {
    vi.useFakeTimers();
    try {
      const { router } = stackApp({ linking: { getInitialUrl: () => new Promise<string>(() => {}) } });
      let launched = false;
      void router.launched.then(() => (launched = true));
      await vi.advanceTimersByTimeAsync(INITIAL_URL_TIMEOUT_MS - 1);
      expect(launched).toBe(false);
      await vi.advanceTimersByTimeAsync(100);
      expect(launched).toBe(true);
      expect(router.state.location.pathname).toBe("/");
    } finally {
      vi.useRealTimers();
    }
  });

  it("the native launch URL wins over getInitialUrl", async () => {
    setIncomingUrlSource(nativeSource("myapp://settings").source);
    const getInitialUrl = vi.fn(() => "myapp://notes/1");
    const { router } = stackApp({ linking: { getInitialUrl } });
    await router.launched;
    expect(router.state.location.pathname).toBe("/settings");
    expect(getInitialUrl).not.toHaveBeenCalled();
  });

  for (const navigationFixes of [true, false]) {
    it(`logged out at a protected deep link, with the fixes ${navigationFixes ? "on" : "off"}: /login is the only entry and no protected loader runs`, async () => {
      setIncomingUrlSource(nativeSource("myapp://notes/42").source);
      const { router, session, hrefs, notesLoader, noteLoader } = stackApp({ navigationFixes });
      session.user = null;
      await router.launched;
      await settle();
      expect(router.state.location.pathname).toBe("/login");
      expect(hrefs()).toEqual(["/login"]);
      expect(notesLoader).not.toHaveBeenCalled();
      expect(noteLoader).not.toHaveBeenCalled();
    });
  }

  it("presents a modal launch target as a modal over the root stack's index", async () => {
    setIncomingUrlSource(nativeSource("myapp://compose").source);
    const { router } = stackApp();
    await router.launched;
    await settle();
    const stack = router.outlets.snapshot().outlets.main!;
    expect(stack.map((entry) => [entry.href, entry.modal === true])).toEqual([
      ["/", false],
      ["/compose", true],
    ]);
  });

  it("presents a modal launch target declared under a tab over that tab", async () => {
    setIncomingUrlSource(nativeSource("myapp://notes/new").source);
    const { router, snapshot, hrefs } = tabsApp();
    await router.launched;
    await settle();
    const main = snapshot().outlets.main!;
    expect(main.map((entry) => [entry.host === true, entry.modal === true])).toEqual([
      [true, false],
      [false, true],
    ]);
    expect(main[1]!.href).toBe("/notes/new");
    expect(snapshot().focused).toBe("/_tabs/notes");
    expect(hrefs("/_tabs/notes")).toEqual(["/notes"]);
  });
});

// search-indexing — begin
describe("search results", () => {
  it("opens an indexed page's app href with source search while running", async () => {
    const native = nativeSource();
    setIncomingUrlSource(native.source);
    const { router } = stackApp();
    await router.launched;
    native.send("/notes/42", "search");
    await settle();
    expect(router.state.location.pathname).toBe("/notes/42");
    expect(router.state.location.state.source).toBe("search");
  });

  it("starts the app at an indexed page with source search on a cold start", async () => {
    setIncomingUrlSource(nativeSource("/notes/42", "search").source);
    const { router } = stackApp();
    await router.launched;
    await settle();
    expect(router.state.location.pathname).toBe("/notes/42");
    expect(router.state.location.state.source).toBe("search");
  });

  it("goes through linking.filter, so the app can refuse a result", async () => {
    const native = nativeSource();
    setIncomingUrlSource(native.source);
    const { router } = stackApp({ linking: { filter: (url) => !url.startsWith("/notes/42") } });
    await router.launched;
    native.send("/notes/42", "search");
    await settle();
    expect(router.state.location.pathname).not.toBe("/notes/42");
  });
});
// search-indexing — end
