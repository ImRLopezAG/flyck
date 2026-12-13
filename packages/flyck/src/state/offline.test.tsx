import "../../test/register";
import { MutationObserver, onlineManager, QueryClient, QueryObserver } from "@tanstack/query-core";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { Matches } from "../router/Matches";
import { RouterContext } from "../router/context";
import { createRouter, type AnyFlyck } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { resetAppStates } from "./appState";
import { setQueryFocusManager } from "./focusManager";
import { resetNetwork, reportNetwork, setQueryOnlineManager, useNetwork, type NetworkState } from "./network";
import { isOfflineError } from "./offline";
import { connectOfflineMutations, OFFLINE_SCOPE, resetSyncStatus, setMutationStorage, useSyncStatus } from "./sync";

const settle = (ms = 10) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const ONLINE: NetworkState = { isConnected: true, type: "wifi", isExpensive: false };
const OFFLINE: NetworkState = { isConnected: false, type: "none", isExpensive: false };

const render = (router: AnyFlyck, node: ReactNode = createElement(Matches)) =>
  renderToString(createElement(RouterContext.Provider, { value: router }, node));

beforeEach(() => {
  resetAppStates();
  resetNetwork();
  resetSyncStatus();
  setMutationStorage(undefined);
});

afterEach(() => {
  setQueryOnlineManager(undefined);
  setQueryFocusManager(undefined);
  onlineManager.setOnline(true);
});

describe("useNetwork", () => {
  const Show = () => {
    const { isConnected, type, isExpensive } = useNetwork();
    return `${String(isConnected)} ${type} ${String(isExpensive)}`;
  };

  it("reads online until the system reports, then follows each report", () => {
    const router = createRouter({ routeTree: createRootRoute(), initialHref: "/" } as never) as AnyFlyck;
    const seen = [render(router, createElement(Show))];
    reportNetwork({ isConnected: true, type: "cellular", isExpensive: true });
    seen.push(render(router, createElement(Show)));
    reportNetwork(OFFLINE);
    seen.push(render(router, createElement(Show)));
    expect(seen).toEqual(["true other false", "true cellular true", "false none false"]);
  });
});

describe("TanStack Query online state", () => {
  it("pauses queries offline and refetches when the network returns, with a queryClient in context", async () => {
    setQueryOnlineManager(onlineManager);
    const queryClient = new QueryClient();
    queryClient.mount();
    const root = createRootRoute();
    createRouter({ routeTree: root, initialHref: "/", context: { queryClient } } as never);
    await settle();

    reportNetwork(OFFLINE);
    expect(onlineManager.isOnline()).toBe(false);
    const queryFn = vi.fn(async () => "feed");
    const observer = new QueryObserver(queryClient, { queryKey: ["feed"], queryFn });
    const stop = observer.subscribe(() => {});
    await settle();
    expect(queryFn).not.toHaveBeenCalled();

    reportNetwork(ONLINE);
    await settle();
    expect(onlineManager.isOnline()).toBe(true);
    expect(queryFn).toHaveBeenCalledTimes(1);
    stop();
    queryClient.unmount();
  });

  it("leaves onlineManager alone without a queryClient in context", async () => {
    setQueryOnlineManager(onlineManager);
    createRouter({ routeTree: createRootRoute(), initialHref: "/" } as never);
    await settle();
    reportNetwork(OFFLINE);
    expect(onlineManager.isOnline()).toBe(true);
  });
});

describe("route offline option (AE22)", () => {
  function feedRouter() {
    const root = createRootRoute({ offline: "cache" } as never);
    const OfflineFeed = () => "feed is offline";
    const feed = createRoute({
      getParentRoute: () => root,
      path: "feed",
      offline: "block",
      offlineComponent: OfflineFeed,
      component: () => "feed data",
    } as never);
    const notes = createRoute({ getParentRoute: () => root, path: "notes", component: () => "cached notes" });
    const errorFeed = createRoute({
      getParentRoute: () => root,
      path: "errors",
      offline: "error",
      errorComponent: ({ error }: { error: unknown }) => `error ${String(isOfflineError(error))}`,
      component: () => "errors data",
    } as never);
    const router = createRouter({
      routeTree: root.addChildren([feed, notes, errorFeed]),
      initialHref: "/feed",
    } as never) as AnyFlyck;
    return router;
  }

  it("shows /feed's offlineComponent offline while /notes keeps its cached screen, and /feed returns online", async () => {
    const router = feedRouter();
    await settle();
    expect(render(router)).toContain("feed data");
    reportNetwork(OFFLINE);
    expect(render(router)).toContain("feed is offline");
    reportNetwork(ONLINE);
    expect(render(router)).toContain("feed data");

    await router.navigate({ to: "/notes" } as never);
    await settle();
    reportNetwork(OFFLINE);
    expect(render(router)).toContain("cached notes");
  });

  it("uses the default offline screen when a blocked route has no offlineComponent", async () => {
    const root = createRootRoute();
    const feed = createRoute({
      getParentRoute: () => root,
      path: "feed",
      offline: "block",
      component: () => "data",
    } as never);
    const router = createRouter({
      routeTree: root.addChildren([feed]),
      initialHref: "/feed",
    } as never) as AnyFlyck;
    await settle();
    reportNetwork(OFFLINE);
    expect(render(router)).not.toContain("data");
  });

  it("'error' raises an OfflineError to the errorComponent, and a __root default applies to child routes", async () => {
    const router = feedRouter();
    await router.navigate({ to: "/errors" } as never);
    await settle();
    reportNetwork(OFFLINE);
    expect(render(router)).toContain("error true");
    reportNetwork(ONLINE);

    const root = createRootRoute({ offline: "block" } as never);
    const child = createRoute({ getParentRoute: () => root, path: "child", component: () => "child data" });
    const inherited = createRouter({
      routeTree: root.addChildren([child]),
      initialHref: "/child",
    } as never) as AnyFlyck;
    await settle();
    expect(render(inherited)).toContain("child data");
    reportNetwork(OFFLINE);
    expect(render(inherited)).not.toContain("child data");
  });

  it("loads a blocked route again when the network returns", async () => {
    const root = createRootRoute();
    const loader = vi.fn(async () => "fresh");
    const feed = createRoute({
      getParentRoute: () => root,
      path: "feed",
      offline: "block",
      loader,
      component: () => "data",
    } as never);
    createRouter({ routeTree: root.addChildren([feed]), initialHref: "/feed" } as never);
    await settle(50);
    const before = loader.mock.calls.length;
    reportNetwork(OFFLINE);
    await settle();
    expect(loader.mock.calls.length).toBe(before);
    reportNetwork(ONLINE);
    await settle(50);
    expect(loader.mock.calls.length).toBe(before + 1);
  });
});

describe("offline mutations", () => {
  function memoryStorage() {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (key: string) => data.get(key),
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    };
  }

  function appClient(sent: string[]) {
    const client = new QueryClient();
    client.setMutationDefaults(["addNote"], {
      mutationFn: async (text: string) => {
        sent.push(text);
        return text;
      },
    });
    return client;
  }

  const add = (client: QueryClient, text: string) =>
    new MutationObserver(client, { mutationKey: ["addNote"] }).mutate(text as never).catch(() => {});

  it("persists mutations made offline across a kill, then replays them in order once online", async () => {
    const storage = memoryStorage();
    setMutationStorage(storage);
    setQueryOnlineManager(onlineManager);
    const sent: string[] = [];
    const first = appClient(sent);
    first.mount();
    const stopFirst = connectOfflineMutations(first);
    reportNetwork(OFFLINE);
    onlineManager.setOnline(false);
    void add(first, "one");
    await settle();
    void add(first, "two");
    await settle();
    expect(sent).toEqual([]);
    expect(storage.data.size).toBe(1);
    expect(JSON.parse(storage.data.get("flyck.offline-mutations")!)).toHaveLength(2);

    // The app is killed: a new process has a new client and the stored queue.
    stopFirst();
    first.unmount();
    resetSyncStatus();
    const second = appClient(sent);
    second.mount();
    connectOfflineMutations(second);
    expect(
      second
        .getMutationCache()
        .getAll()
        .filter((m) => m.state.isPaused),
    ).toHaveLength(2);
    reportNetwork(ONLINE);
    onlineManager.setOnline(true);
    await settle(50);
    expect(sent).toEqual(["one", "two"]);
    expect(storage.data.size).toBe(0);
    second.unmount();
  });

  it("keeps the same write ID across a lost response, restart and transient replay failure", async () => {
    vi.useFakeTimers();
    const storage = memoryStorage();
    setQueryOnlineManager(onlineManager);
    const attempts: string[] = [];
    const launch = () => {
      // Only the serialized values survive, never the adapter's in-process queue.
      setMutationStorage({ ...storage });
      const client = new QueryClient();
      client.setMutationDefaults(["addNote"], {
        mutationFn: async (_text: string, { meta }) => {
          attempts.push(String(meta?.offlineMutationId));
          if (attempts.length === 1) return new Promise<string>(() => {});
          if (attempts.length === 2) throw new Error("503");
          return "saved";
        },
      });
      client.mount();
      const stop = connectOfflineMutations(client);
      return {
        client,
        close: () => {
          stop();
          client.unmount();
          resetSyncStatus();
        },
      };
    };
    let app = launch();
    try {
      reportNetwork(OFFLINE);
      onlineManager.setOnline(false);
      void add(app.client, "one");
      await vi.advanceTimersByTimeAsync(0);
      expect(attempts).toEqual([]);
      reportNetwork(ONLINE);
      onlineManager.setOnline(true);
      await vi.advanceTimersByTimeAsync(0);
      const stored = JSON.parse(storage.data.get("flyck.offline-mutations")!);
      expect(stored).toHaveLength(1);
      const id = stored[0].meta.offlineMutationId;
      expect(id).toEqual(expect.any(String));
      expect(attempts).toEqual([id]);
      app.close();
      app = launch();
      await vi.advanceTimersByTimeAsync(0);
      expect(attempts).toEqual([id, id]);
      expect(storage.data.size).toBe(1);
      await vi.advanceTimersByTimeAsync(1000);
      expect(storage.data.size).toBe(0);
      app.close();
      app = launch();
      await vi.advanceTimersByTimeAsync(120_000);
      expect(attempts).toEqual([id, id, id]);
      expect(app.client.getMutationCache().getAll()).toHaveLength(0);
    } finally {
      app.close();
      vi.useRealTimers();
    }
  });

  it("useSyncStatus counts a mutation as pending, then synced with lastSyncedAt", async () => {
    setMutationStorage(memoryStorage());
    setQueryOnlineManager(onlineManager);
    const sent: string[] = [];
    const client = appClient(sent);
    client.mount();
    connectOfflineMutations(client);
    const Show = () => {
      const { pending, failed, lastSyncedAt } = useSyncStatus();
      return `${pending} ${failed} ${String(lastSyncedAt !== undefined)}`;
    };
    const router = createRouter({ routeTree: createRootRoute(), initialHref: "/" } as never) as AnyFlyck;
    expect(render(router, createElement(Show))).toBe("0 0 false");

    reportNetwork(OFFLINE);
    onlineManager.setOnline(false);
    void add(client, "one");
    await settle();
    expect(render(router, createElement(Show))).toBe("1 0 false");

    reportNetwork(ONLINE);
    onlineManager.setOnline(true);
    await settle(50);
    expect(render(router, createElement(Show))).toBe("0 0 true");
    expect(client.getMutationCache().getAll()[0]?.options.scope?.id).toBe(OFFLINE_SCOPE);
    client.unmount();
  });

  it("useSyncStatus counts a change the server refuses while online as failed", async () => {
    setMutationStorage(memoryStorage());
    setQueryOnlineManager(onlineManager);
    resetSyncStatus();
    const client = new QueryClient();
    client.setMutationDefaults(["addNote"], {
      mutationFn: async () => {
        throw new Error("422 Unprocessable Entity");
      },
      retry: false,
    });
    client.mount();
    const stop = connectOfflineMutations(client);
    reportNetwork(ONLINE);
    onlineManager.setOnline(true);
    const Show = () => {
      const { pending, failed } = useSyncStatus();
      return `${pending} ${failed}`;
    };
    const router = createRouter({ routeTree: createRootRoute(), initialHref: "/" } as never) as AnyFlyck;
    void add(client, "refused");
    await settle(50);
    expect(render(router, createElement(Show))).toBe("0 1");
    stop();
    client.unmount();
  });

  it("retries a failing replay with backoff and reports it failed once it gives up", async () => {
    vi.useFakeTimers();
    try {
      setMutationStorage(memoryStorage());
      setQueryOnlineManager(onlineManager);
      const client = new QueryClient();
      const calls = vi.fn(async () => {
        throw new Error("server down");
      });
      client.setMutationDefaults(["addNote"], { mutationFn: calls });
      client.mount();
      connectOfflineMutations(client);
      reportNetwork(OFFLINE);
      onlineManager.setOnline(false);
      void add(client, "one");
      await vi.advanceTimersByTimeAsync(0);
      reportNetwork(ONLINE);
      onlineManager.setOnline(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(calls).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1000);
      expect(calls).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1000);
      expect(calls).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(120_000);
      expect(calls).toHaveBeenCalledTimes(6);
      const router = createRouter({ routeTree: createRootRoute(), initialHref: "/" } as never) as AnyFlyck;
      const Show = () => `failed ${useSyncStatus().failed}`;
      expect(render(router, createElement(Show))).toBe("failed 1");
      client.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does nothing for a client that is not TanStack Query's", () => {
    expect(connectOfflineMutations(undefined)()).toBeUndefined();
    expect(connectOfflineMutations({})()).toBeUndefined();
  });
});
