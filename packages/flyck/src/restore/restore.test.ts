import "../../test/register";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { setIncomingUrlSource } from "../linking/linking";
import { createMiddleware } from "../middleware/createMiddleware";
import { redirect } from "../middleware/redirect";
import { createRouter, type AnyFlyck } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { attachSlots } from "../slots/slotRouter";
import { firstLoadSettled } from "../splash/firstLoad";
import { readSnapshot, setNavigationStateStore, type SavedNavigationState } from "./snapshot";

const settle = (ms = 30) => new Promise<void>((resolve) => setTimeout(resolve, ms));

afterEach(() => {
  setNavigationStateStore(undefined);
  setIncomingUrlSource(undefined);
});

/**
 * The native store as the system treats it: `osKill` keeps the last saved snapshot for the next
 * launch, as an OS-initiated close does; a launch without it is a user's swipe-kill.
 */
function systemStore() {
  let saved: string | undefined;
  let restored: SavedNavigationState | undefined;
  setNavigationStateStore({
    save: (_windowId, snapshot) => (saved = snapshot),
    takeRestored: () => {
      const taken = restored;
      restored = undefined;
      return taken;
    },
  });
  return {
    osKill(savedAt = Date.now()) {
      restored = saved === undefined ? undefined : { snapshot: saved, savedAt };
    },
  };
}

/**
 * `__root` stack → `_tabs` with a Notes tab (`/notes`, `/notes/$id`, `/notes/$id/edit` which sets
 * `restore: false`) and a Settings tab (`/settings`, `/settings/a`, `/settings/a/b`), plus a
 * `player` slot with `/queue`.
 */
function tabsApp(options: { maxAgeMs?: number; settingsRestore?: false } = {}) {
  const { settingsRestore, ...restoreOptions } = options;
  const root = createRootRoute({} as never);
  const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" } as never);
  const notes = createRoute({ getParentRoute: () => tabs, path: "notes" } as never);
  const notesIndex = createRoute({ getParentRoute: () => notes, path: "/" } as never);
  const note = createRoute({ getParentRoute: () => notes, path: "$id" } as never);
  const edit = createRoute({ getParentRoute: () => notes, path: "$id/edit", restore: false } as never);
  const settings = createRoute({ getParentRoute: () => tabs, path: "settings" } as never);
  const settingsIndex = createRoute({
    getParentRoute: () => settings,
    path: "/",
    ...(settingsRestore === undefined ? {} : { restore: settingsRestore }),
  } as never);
  const a = createRoute({ getParentRoute: () => settings, path: "a" } as never);
  const b = createRoute({ getParentRoute: () => settings, path: "a/b" } as never);
  const routeTree = root.addChildren([
    tabs.addChildren([notes.addChildren([notesIndex, note, edit]), settings.addChildren([settingsIndex, a, b])]),
  ]);
  const router = createRouter({
    routeTree,
    initialHref: "/notes",
    navigationFixes: true,
    linking: { prefixes: ["myapp://"] },
    restoreState: { enabled: true, ...restoreOptions },
  } as never) as unknown as AnyFlyck;
  const stub = createRootRoute();
  const queue = createRoute({ getParentRoute: () => stub, path: "queue" } as never);
  attachSlots(router, [["/_tabs", "player", stub.addChildren([queue]), () => null]]);
  const hrefs = (outlet: string) => router.outlets.snapshot().outlets[outlet]!.map((entry) => entry.href);
  return { router, hrefs };
}

/** A root stack with `/`, `/login`, and the auth-guarded `/notes` and `/notes/$id`. */
function stackApp(session: { user: string | null }) {
  const auth = createMiddleware().handler(({ next }) => {
    if (session.user === null) throw redirect({ to: "/login" } as never);
    return next();
  });
  const notesLoader = vi.fn(() => "notes");
  const noteLoader = vi.fn(() => "note");
  const root = createRootRoute({} as never);
  const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const login = createRoute({ getParentRoute: () => root, path: "login" } as never);
  const authed = createRoute({ getParentRoute: () => root, id: "_authed", middleware: [auth] } as never);
  const notes = createRoute({ getParentRoute: () => authed, path: "notes", loader: notesLoader } as never);
  const note = createRoute({ getParentRoute: () => authed, path: "notes/$id", loader: noteLoader } as never);
  const router = createRouter({
    routeTree: root.addChildren([home, login, authed.addChildren([notes, note])]),
    restoreState: { enabled: true },
  } as never) as unknown as AnyFlyck;
  const hrefs = () => router.outlets.snapshot().outlets.main!.map((entry) => entry.href);
  return { router, hrefs, notesLoader, noteLoader };
}

/** Two tabs with deep stacks, an open slot, and Settings focused by a native tab switch. */
async function leaveTabsApp() {
  const { router } = tabsApp();
  await router.launched;
  for (const to of ["/settings/a", "/settings/a/b", "/notes/1", "/notes/2"]) {
    await router.navigate({ to } as never);
  }
  await router.slots.player!.router.navigate({ to: "/queue" } as never);
  router.outlets.tabSelected("/_tabs/settings");
  await settle();
  router.disconnect();
}

describe("navigation state restoration", () => {
  it("rebuilds both tabs' stacks and the open slot, and focuses the saved tab", async () => {
    const system = systemStore();
    await leaveTabsApp();
    system.osKill();

    const { router, hrefs } = tabsApp();
    await router.launched;
    await settle();
    expect(hrefs("/_tabs/notes")).toEqual(["/notes", "/notes/1", "/notes/2"]);
    expect(hrefs("/_tabs/settings")).toEqual(["/settings", "/settings/a", "/settings/a/b"]);
    expect(hrefs("player").slice(1)).toEqual(["/queue"]);
    expect(router.outlets.snapshot().focused).toBe("/_tabs/settings");
    expect(router.state.location.pathname).toBe("/settings/a/b");
    expect(router.state.location.state.source).toBe("restore");
  });

  it("stops replaying later screens and slots when a window closes mid-restore", async () => {
    const system = systemStore();
    await leaveTabsApp();
    system.osKill();
    const { router } = tabsApp();
    const navigate = vi.spyOn(router, "navigate");
    const slot = vi.spyOn(router.slots.player!.router, "navigate");
    router.subscribe("onResolved", ({ toLocation }) => {
      if (toLocation.state.source === "restore") router.disconnect();
    });
    await router.launched;
    expect(navigate).toHaveBeenCalledOnce();
    expect(slot).not.toHaveBeenCalled();
  });

  it("restores a stack up to the parent of a `restore: false` screen", async () => {
    const system = systemStore();
    const first = tabsApp();
    await first.router.launched;
    await first.router.navigate({ to: "/notes/1" } as never);
    await first.router.navigate({ to: "/notes/1/edit" } as never);
    first.router.disconnect();
    system.osKill();

    const { router, hrefs } = tabsApp();
    await router.launched;
    await settle();
    expect(hrefs("/_tabs/notes")).toEqual(["/notes", "/notes/1"]);
    expect(router.state.location.pathname).toBe("/notes/1");
  });

  it("leaves out a stack whose first screen sets `restore: false`, with the screens above it", async () => {
    const system = systemStore();
    const first = tabsApp({ settingsRestore: false });
    await first.router.launched;
    await first.router.navigate({ to: "/settings/a" } as never);
    await first.router.navigate({ to: "/settings/a/b" } as never);
    await first.router.navigate({ to: "/notes/1" } as never);
    first.router.disconnect();
    system.osKill();

    const { router, hrefs } = tabsApp({ settingsRestore: false });
    await router.launched;
    await settle();
    expect(hrefs("/_tabs/settings")).toEqual(["/settings"]);
    expect(hrefs("/_tabs/notes")).toEqual(["/notes", "/notes/1"]);
  });

  it("settles the first load for the splash only after the restore replay rebuilt every outlet", async () => {
    const system = systemStore();
    await leaveTabsApp();
    system.osKill();

    const { router, hrefs } = tabsApp();
    await firstLoadSettled(router);
    expect(hrefs("/_tabs/notes")).toEqual(["/notes", "/notes/1", "/notes/2"]);
    expect(hrefs("/_tabs/settings")).toEqual(["/settings", "/settings/a", "/settings/a/b"]);
    expect(hrefs("player").slice(1)).toEqual(["/queue"]);
  });

  it("ignores saved state older than maxAgeMs", async () => {
    const system = systemStore();
    await leaveTabsApp();
    system.osKill(Date.now() - 10_000);

    const { router, hrefs } = tabsApp({ maxAgeMs: 5_000 });
    await router.launched;
    await settle();
    expect(hrefs("/_tabs/notes")).toEqual(["/notes"]);
    expect(hrefs("/_tabs/settings")).toEqual(["/settings"]);
    expect(router.state.location.pathname).toBe("/notes");
  });

  it("starts at the initial route after a user's swipe-kill, which leaves no saved state", async () => {
    systemStore();
    await leaveTabsApp();

    const { router, hrefs } = tabsApp();
    await router.launched;
    await settle();
    expect(hrefs("/_tabs/settings")).toEqual(["/settings"]);
    expect(router.state.location.pathname).toBe("/notes");
  });

  it("logged out, a restored protected stack redirects to /login and no protected screen loads", async () => {
    const system = systemStore();
    const session = { user: "ada" as string | null };
    const first = stackApp(session);
    await first.router.launched;
    await first.router.navigate({ to: "/notes" } as never);
    await first.router.navigate({ to: "/notes/42" } as never);
    expect(first.hrefs()).toEqual(["/", "/notes", "/notes/42"]);
    first.router.disconnect();
    system.osKill();
    session.user = null;

    const { router, hrefs, notesLoader, noteLoader } = stackApp(session);
    await router.launched;
    await settle();
    expect(router.state.location.pathname).toBe("/login");
    expect(hrefs()).toEqual(["/", "/login"]);
    expect(notesLoader).not.toHaveBeenCalled();
    expect(noteLoader).not.toHaveBeenCalled();
  });

  it("a cold start with a deep link and saved state opens the deep link", async () => {
    const system = systemStore();
    await leaveTabsApp();
    system.osKill();
    setIncomingUrlSource({ takeInitialUrl: () => ({ url: "myapp://notes/7" }), subscribe: () => () => {} });

    const { router, hrefs } = tabsApp();
    await router.launched;
    await settle();
    expect(router.state.location.pathname).toBe("/notes/7");
    expect(hrefs("/_tabs/notes")).toEqual(["/notes", "/notes/7"]);
    expect(hrefs("/_tabs/settings")).toEqual(["/settings"]);
  });
});

describe("readSnapshot", () => {
  it("rejects an unreadable snapshot and one with an href that leaves the app", () => {
    const now = Date.now();
    expect(readSnapshot({ snapshot: "{", savedAt: now }, { now })).toBeUndefined();
    for (const outlets of [[], { main: ["/\\external"] }, { main: ["/\t/external"] }]) {
      const snapshot = JSON.stringify({ version: 1, focused: "main", outlets });
      expect(readSnapshot({ snapshot, savedAt: now }, { now })).toBeUndefined();
    }
    const offApp = JSON.stringify({ version: 1, focused: "main", outlets: { main: ["//evil.com"] } });
    expect(readSnapshot({ snapshot: offApp, savedAt: now }, { now })).toBeUndefined();
  });
});
