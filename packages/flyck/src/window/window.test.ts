import "../../test/register";
import { QueryClient } from "@tanstack/query-core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { setIncomingUrlSource, type IncomingUrl } from "../linking/linking";
import { createRouter, type AnyFlyck } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { firstLoadSettled } from "../splash/firstLoad";
import { resetAppStates, setConnectingWindow } from "../state/appState";
import { openWindow, setWindowOpener, windowOf } from "./openWindow";

afterEach(() => {
  setIncomingUrlSource(undefined);
  setWindowOpener(undefined);
  setConnectingWindow(undefined);
  resetAppStates();
});

const queryClient = new QueryClient();

/** The app's getRouter: a router per window, sharing the module's QueryClient. */
function getRouter() {
  const notesLoader = vi.fn(() => queryClient.ensureQueryData({ queryKey: ["notes"], queryFn: () => ["a", "b"] }));
  const root = createRootRoute({} as never);
  const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const notes = createRoute({ getParentRoute: () => root, path: "notes", loader: notesLoader } as never);
  const note = createRoute({ getParentRoute: () => root, path: "notes/$id" } as never);
  const router = createRouter({
    routeTree: root.addChildren([home, notes, note]),
    linking: { prefixes: ["myapp://"] },
  } as never) as unknown as AnyFlyck;
  return { router, notesLoader };
}

function windowFor(id: string) {
  setConnectingWindow(id);
  return getRouter();
}

describe("multi-window", () => {
  it("two windows hold independent locations, and only the first is primary", async () => {
    const first = windowFor("scene-a");
    const second = windowFor("scene-b");
    await Promise.all([firstLoadSettled(first.router), firstLoadSettled(second.router)]);
    await first.router.navigate({ to: "/notes/$id", params: { id: "1" } } as never);
    expect(first.router.state.location.pathname).toBe("/notes/1");
    expect(second.router.state.location.pathname).toBe("/");
    expect(windowOf(first.router)).toEqual({ id: "scene-a", isPrimary: true });
    expect(windowOf(second.router)).toEqual({ id: "scene-b", isPrimary: false });
  });

  it("a shared QueryClient serves cached data to both windows", async () => {
    const first = windowFor("scene-a");
    const second = windowFor("scene-b");
    await first.router.navigate({ to: "/notes" } as never);
    await second.router.navigate({ to: "/notes" } as never);
    expect(queryClient.getQueryData(["notes"])).toEqual(["a", "b"]);
    expect(queryClient.getQueryCache().find({ queryKey: ["notes"] })?.state.dataUpdateCount).toBe(1);
  });

  it("opens a URL only in the window it arrived for", async () => {
    let listener: ((incoming: IncomingUrl) => void) | undefined;
    setIncomingUrlSource({ takeInitialUrl: () => undefined, subscribe: (next) => ((listener = next), () => {}) });
    const first = windowFor("scene-a");
    const second = windowFor("scene-b");
    await Promise.all([first.router.launched, second.router.launched]);
    listener!({ url: "myapp://notes/7", windowId: "scene-b" });
    await new Promise<void>((resolve) => setTimeout(resolve, 30));
    expect(first.router.state.location.pathname).toBe("/");
    expect(second.router.state.location.pathname).toBe("/notes/7");
  });

  it("opens a route in a new window where the platform can, and navigates where it cannot", async () => {
    const { router } = windowFor("scene-a");
    await firstLoadSettled(router);
    const opened: unknown[] = [];
    setWindowOpener((href) => (opened.push(href), true));
    expect(await openWindow({ to: "/notes/$id", params: { id: "3" } } as never)).toBe(true);
    expect(opened).toEqual(["/notes/3"]);
    expect(router.state.location.pathname).toBe("/");

    setWindowOpener(() => false);
    expect(await openWindow({ to: "/notes/$id", params: { id: "4" } } as never)).toBe(false);
    expect(router.state.location.pathname).toBe("/notes/4");
  });
});
