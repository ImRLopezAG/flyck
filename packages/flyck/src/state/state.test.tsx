import "../../test/register";
import { focusManager, QueryClient, QueryObserver } from "@tanstack/query-core";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ScreenContext } from "../native/screenEvents";
import { RouterContext } from "../router/context";
import { createRouter, type AnyFlyck } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { reportAppState, resetAppStates, setConnectingWindow, type AppState } from "./appState";
import { setQueryFocusManager } from "./focusManager";
import { useAppState, useScreenActive } from "./index";

const settle = (ms = 10) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function notesRouter(context?: Record<string, unknown>) {
  const root = createRootRoute();
  const notes = createRoute({ getParentRoute: () => root, path: "notes" });
  const note = createRoute({ getParentRoute: () => root, path: "notes/$id" });
  return createRouter({
    routeTree: root.addChildren([notes, note]),
    initialHref: "/notes",
    context,
  } as never) as AnyFlyck;
}

const render = (router: AnyFlyck, node: ReactNode, nativeKey?: string) =>
  renderToString(
    createElement(
      RouterContext.Provider,
      { value: router },
      nativeKey === undefined
        ? node
        : createElement(ScreenContext.Provider, { value: { nativeKey, register: () => () => {} } }, node),
    ),
  );

function ShowAppState() {
  return `state ${useAppState()}`;
}

function ShowScreenActive() {
  return `active ${String(useScreenActive())}`;
}

beforeEach(() => {
  resetAppStates();
  setConnectingWindow("window-1");
  reportAppState("window-1", "active");
});

afterEach(() => {
  setQueryFocusManager(undefined);
});

describe("app state", () => {
  it("backgrounding moves useAppState through inactive to background, and foregrounding reverses it", async () => {
    const router = notesRouter();
    await settle();
    const seen: string[] = [render(router, createElement(ShowAppState))];
    const steps: AppState[] = ["inactive", "background", "inactive", "active"];
    for (const state of steps) {
      reportAppState("window-1", state);
      seen.push(render(router, createElement(ShowAppState)));
    }
    expect(seen).toEqual(["state active", "state inactive", "state background", "state inactive", "state active"]);
  });

  it("router.subscribe('onAppStateChange') receives each transition once", async () => {
    const router = notesRouter();
    await settle();
    const events: string[] = [];
    router.subscribe("onAppStateChange", (event) => events.push(`${event.previous} -> ${event.state}`));
    reportAppState("window-1", "inactive");
    reportAppState("window-1", "inactive");
    reportAppState("window-1", "background");
    reportAppState("window-1", "inactive");
    reportAppState("window-1", "active");
    expect(events).toEqual([
      "active -> inactive",
      "inactive -> background",
      "background -> inactive",
      "inactive -> active",
    ]);
  });

  it("is tracked per window: another window going to the background leaves the router's window active", async () => {
    const router = notesRouter();
    await settle();
    const events: string[] = [];
    router.subscribe("onAppStateChange", (event) => events.push(event.state));
    reportAppState("window-2", "active");
    reportAppState("window-2", "background");
    expect(router.appState).toBe("active");
    expect(events).toEqual([]);
  });

  it("useScreenActive is false for a blurred screen while active, and false for the focused screen while backgrounded", async () => {
    const router = notesRouter();
    await settle();
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    await settle();
    const [below, top] = router.outlets.snapshot().outlets.main!.map((entry) => entry.nativeKey);
    expect(render(router, createElement(ShowScreenActive), top)).toBe("active true");
    expect(render(router, createElement(ShowScreenActive), below)).toBe("active false");
    reportAppState("window-1", "inactive");
    reportAppState("window-1", "background");
    expect(render(router, createElement(ShowScreenActive), top)).toBe("active false");
  });

  it("with queryClient in context, a stale query refetches when the app returns to active", async () => {
    setQueryFocusManager(focusManager);
    const queryClient = new QueryClient();
    queryClient.mount();
    const queryFn = vi.fn(async () => "notes");
    const observer = new QueryObserver(queryClient, { queryKey: ["notes"], queryFn, staleTime: 0 });
    const stop = observer.subscribe(() => {});
    await settle();
    expect(queryFn).toHaveBeenCalledTimes(1);

    notesRouter({ queryClient });
    await settle();
    reportAppState("window-1", "inactive");
    reportAppState("window-1", "background");
    await settle();
    expect(queryFn).toHaveBeenCalledTimes(1);
    reportAppState("window-1", "inactive");
    reportAppState("window-1", "active");
    await settle();
    expect(queryFn).toHaveBeenCalledTimes(2);
    stop();
    queryClient.unmount();
  });
});
