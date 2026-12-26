import "../test/register";
import type { AnyRouter } from "@tanstack/router-core";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { act, create } from "react-test-renderer";
import { withVariant } from "./route";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createRootRoute, createRoute, createRouter, Matches } from "flyck";
import { ownOptions, reportAppState, resetAppStates, RouterContext, withMiddleware } from "flyck/kit";
import { growthbook, posthog } from "./adapters";
import { observeInstrumentation, publishAuth } from "flyck/kit";
import type { ExposureEvent } from "./exposure";
import { connectFlags } from "./connect";
import { configureFlagRuntime, installFlags, refreshFlags, registerFlagDeclaration, resetFlags } from "./registry";
import { createFlagStore, type FlagStorage } from "./store";
import type { FlagDeclaration, FlagFetchContext, FlagSnapshot, FlagsAdapter } from "./types";

const settle = (ms = 15) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const render = (router: AnyRouter) =>
  renderToString(createElement(RouterContext.Provider, { value: router }, createElement(Matches)));

/** An in-memory stand-in for the MMKV instance that keeps the last snapshot. */
function memory(initial?: FlagSnapshot): FlagStorage & { saved: () => unknown } {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set("snapshot", JSON.stringify(initial));
  return {
    getString: (key) => data.get(key),
    set: (key, value) => void data.set(key, value),
    saved: () => (data.has("snapshot") ? JSON.parse(data.get("snapshot")!) : undefined),
  };
}

/** An adapter whose answer the test controls, and which records who it was asked for. */
function controlled(answer: () => Promise<FlagSnapshot> | FlagSnapshot) {
  const asked: FlagFetchContext[] = [];
  const adapter: FlagsAdapter = {
    name: "test",
    fetch: async (context) => {
      asked.push(context);
      return answer();
    },
  };
  return { adapter, asked };
}

const declaration: FlagDeclaration = { "new-editor": false, checkout: ["control", "green"] };
const never = () => new Promise<FlagSnapshot>(() => {});

function storeOf(options: { cached?: FlagSnapshot; answer?: () => Promise<FlagSnapshot> | FlagSnapshot }) {
  const storage = memory(options.cached);
  const { adapter, asked } = controlled(options.answer ?? never);
  const store = createFlagStore({ adapter, storage, declaration: () => declaration, userId: () => "ada" });
  return { store, storage, asked };
}

describe("flag store", () => {
  it("treats inherited names as undeclared flags, including after an identity reset", async () => {
    let user = "ada";
    const { adapter } = controlled(never);
    const store = createFlagStore({ adapter, storage: memory(), declaration: () => ({}), userId: () => user });
    expect(store.get("toString")).toBe(false);
    user = "grace";
    void store.refresh();
    expect(store.get("toString")).toBe(false);
  });

  it("fetches and saves ordinary and prototype-named values together", async () => {
    const { store, storage } = storeOf({ answer: () => ({ ordinary: true, constructor: "green" }) });
    await store.refresh();
    expect(store.get("ordinary")).toBe(true);
    expect(store.variant("constructor")).toBe("green");
    expect(storage.saved()).toEqual({ ordinary: true, constructor: "green" });
  });

  it("uses the declared default for a prototype-named flag", () => {
    const store = createFlagStore({
      adapter: controlled(never).adapter,
      storage: memory(),
      declaration: () => ({ constructor: true }),
      userId: () => undefined,
    });
    expect(store.get("constructor")).toBe(true);
  });

  it("allows a retry when the provider throws before returning a promise", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let attempts = 0;
    const adapter: FlagsAdapter = {
      name: "test",
      fetch: () => {
        if (++attempts === 1) throw new Error("unavailable");
        return Promise.resolve({ "new-editor": true });
      },
    };
    const store = createFlagStore({ adapter, storage: memory(), declaration: () => declaration, userId: () => "ada" });
    try {
      await store.refresh();
      await store.refresh();
      expect(store.get("new-editor")).toBe(true);
    } finally {
      warn.mockRestore();
    }
  });

  it("still notifies other subscribers when one throws during a refresh or sign-out", async () => {
    let user: string | undefined = "ada";
    const { adapter } = controlled((): FlagSnapshot => (user ? { "new-editor": true } : {}));
    const store = createFlagStore({ adapter, storage: memory(), declaration: () => declaration, userId: () => user });
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    const listener = vi.fn();
    try {
      store.subscribe(() => {
        throw new Error("listener failed");
      });
      store.subscribe(listener);
      await store.refresh();
      user = undefined;
      await store.refresh();
      expect(listener).toHaveBeenCalledTimes(2);
      expect(report).toHaveBeenCalledTimes(2);
      expect(store.get("new-editor")).toBe(false);
    } finally {
      report.mockRestore();
    }
  });

  it("reads the cached values before any fetch answers", () => {
    const { store } = storeOf({ cached: { "new-editor": true, checkout: "green" } });
    expect(store.get("new-editor")).toBe(true);
    expect(store.variant("checkout")).toBe("green");
  });

  it("uses the declared default for a flag the provider never reported, and off for an undeclared one", () => {
    const { store } = storeOf({});
    expect(store.get("new-editor")).toBe(false);
    expect(store.get("undeclared")).toBe(false);
    expect(store.variant("checkout")).toBeUndefined();
  });

  it("a fetch replaces the values, saves them for the next start and names what changed", async () => {
    const { store, storage, asked } = storeOf({
      cached: { "new-editor": false },
      answer: () => ({ "new-editor": true, checkout: "green" }),
    });
    const changes: (readonly string[])[] = [];
    store.subscribe((changed) => changes.push(changed));
    await store.refresh();
    expect(store.get("new-editor")).toBe(true);
    expect(storage.saved()).toEqual({ "new-editor": true, checkout: "green" });
    expect(changes).toEqual([["new-editor", "checkout"]]);
    expect(asked).toEqual([{ userId: "ada" }]);
  });

  it("a failed fetch keeps the cached values and saves nothing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { store, storage } = storeOf({
      cached: { "new-editor": true },
      answer: () => Promise.reject(new Error("offline")),
    });
    await store.refresh();
    expect(store.get("new-editor")).toBe(true);
    expect(storage.saved()).toEqual({ "new-editor": true });
    warn.mockRestore();
  });

  it("drops a value of the wrong kind and a variant the declaration does not list", async () => {
    const { store, storage } = storeOf({
      answer: () => ({ "new-editor": "yes", checkout: "purple", other: true }) as FlagSnapshot,
    });
    await store.refresh();
    expect(store.get("new-editor")).toBe(false);
    expect(store.variant("checkout")).toBeUndefined();
    expect(storage.saved()).toEqual({ other: true });
  });

  it("ignores a corrupt cache", () => {
    const storage = memory();
    storage.set("snapshot", "{not json");
    const { adapter } = controlled(never);
    const store = createFlagStore({ adapter, storage, declaration: () => declaration, userId: () => undefined });
    expect(store.get("new-editor")).toBe(false);
  });

  it("keeps an experiment's variant for the session when a fetch assigns another, until the next start", async () => {
    const { store, storage } = storeOf({ cached: { checkout: "control" }, answer: () => ({ checkout: "green" }) });
    expect(store.variant("checkout")).toBe("control");
    await store.refresh();
    expect(store.variant("checkout")).toBe("control");
    expect(storage.saved()).toEqual({ checkout: "green" });
    const nextStart = createFlagStore({
      adapter: controlled(never).adapter,
      storage,
      declaration: () => declaration,
      userId: () => undefined,
    });
    expect(nextStart.variant("checkout")).toBe("green");
  });

  it("an experiment with no assignment yet takes the first one a fetch brings", async () => {
    const { store } = storeOf({ answer: () => ({ checkout: "green" }) });
    expect(store.variant("checkout")).toBeUndefined();
    await store.refresh();
    expect(store.variant("checkout")).toBe("green");
  });

  it("shares one request between concurrent refreshes", async () => {
    const { store, asked } = storeOf({ answer: () => ({}) });
    await Promise.all([store.refresh(), store.refresh()]);
    expect(asked).toHaveLength(1);
  });

  it("reports an experiment's exposure once per session, naming the adapter", () => {
    const { store } = storeOf({ cached: { checkout: "green" } });
    const seen: ExposureEvent[] = [];
    const stop = observeInstrumentation((event) => {
      if (event.type === "exposure")
        seen.push({ experiment: event.experiment, variant: event.variant, adapter: event.adapter });
    });
    store.expose("checkout", "green");
    store.expose("checkout", "green");
    stop();
    expect(seen).toEqual([{ experiment: "checkout", variant: "green", adapter: "test" }]);
  });
});

describe("flag store identity", () => {
  /** An adapter whose requests the test settles one by one, per user. */
  function deferred() {
    const pending: { userId: string | undefined; resolve: (snapshot: FlagSnapshot) => void }[] = [];
    const adapter: FlagsAdapter = {
      name: "test",
      fetch: ({ userId }) => new Promise<FlagSnapshot>((resolve) => pending.push({ userId, resolve })),
    };
    return { adapter, pending };
  }
  function build(initial?: FlagSnapshot) {
    const { adapter, pending } = deferred();
    const storage = memory(initial);
    const state = { user: "A" as string | undefined };
    const store = createFlagStore({ adapter, storage, declaration: () => declaration, userId: () => state.user });
    return { store, storage, pending, state };
  }

  it("starts a request for the new user while the previous user's is still pending, and ignores the old answer", async () => {
    const { store, storage, pending, state } = build();
    const first = store.refresh();
    state.user = "B";
    const second = store.refresh();
    expect(pending.map((request) => request.userId)).toEqual(["A", "B"]);
    pending[0]!.resolve({ "new-editor": true });
    await first;
    expect(store.get("new-editor")).toBe(false);
    expect(storage.saved()).toEqual({});
    pending[1]!.resolve({ checkout: "green" });
    await second;
    expect(store.variant("checkout")).toBe("green");
    expect(store.get("new-editor")).toBe(false);
    expect(storage.saved()).toEqual({ checkout: "green" });
  });

  it("keeps sharing one request for the same user", async () => {
    const { store, pending } = build();
    const first = store.refresh();
    const second = store.refresh();
    expect(pending).toHaveLength(1);
    pending[0]!.resolve({});
    await Promise.all([first, second]);
  });

  it("drops an answer that arrives after sign-out and does not show the previous user's values", async () => {
    const { store, storage, pending, state } = build({ "new-editor": true });
    const first = store.refresh();
    state.user = undefined;
    const second = store.refresh();
    expect(store.get("new-editor")).toBe(false);
    pending[0]!.resolve({ "new-editor": true, checkout: "green" });
    await first;
    expect(store.get("new-editor")).toBe(false);
    expect(store.variant("checkout")).toBeUndefined();
    pending[1]!.resolve({});
    await second;
    expect(storage.saved()).toEqual({});
  });

  it("a user never reads the previous user's cached values, nor their pinned variant", async () => {
    const { store, pending, state } = build({ checkout: "green", "new-editor": true });
    expect(store.variant("checkout")).toBe("green");
    state.user = "B";
    const refreshed = store.refresh();
    expect(store.get("new-editor")).toBe(false);
    expect(store.variant("checkout")).toBeUndefined();
    pending[0]!.resolve({ checkout: "control" });
    await refreshed;
    expect(store.variant("checkout")).toBe("control");
  });

  it("settles on the last identity after several changes in a row, whatever order answers come in", async () => {
    const { store, storage, pending, state } = build();
    const all: Promise<void>[] = [store.refresh()];
    for (const user of ["B", undefined, "C"]) {
      state.user = user;
      all.push(store.refresh());
    }
    expect(pending.map((request) => request.userId)).toEqual(["A", "B", undefined, "C"]);
    pending[3]!.resolve({ checkout: "green" });
    pending[1]!.resolve({ checkout: "control" });
    pending[0]!.resolve({ "new-editor": true });
    pending[2]!.resolve({ "new-editor": true });
    await Promise.all(all);
    expect(store.variant("checkout")).toBe("green");
    expect(store.get("new-editor")).toBe(false);
    expect(storage.saved()).toEqual({ checkout: "green" });
  });

  it("does not reuse a cache saved for another user at the next start", async () => {
    const { store, storage, pending } = build();
    const refreshed = store.refresh();
    pending[0]!.resolve({ "new-editor": true });
    await refreshed;
    const nextStart = createFlagStore({
      adapter: deferred().adapter,
      storage,
      declaration: () => declaration,
      userId: () => "B",
    });
    expect(nextStart.get("new-editor")).toBe(true);
    void nextStart.refresh();
    expect(nextStart.get("new-editor")).toBe(false);
  });
});

describe("flag store and auth", () => {
  afterEach(() => {
    publishAuth({ status: "signedOut" });
    resetFlags();
  });

  it("keeps the cached owner's values while auth is loading and refreshes once it settles", async () => {
    const storage = memory({ "new-editor": true });
    storage.set("owner", "ada");
    const user = { id: undefined as string | undefined };
    configureFlagRuntime({ storage: () => storage, userId: () => user.id });
    registerFlagDeclaration(declaration);
    const { adapter, asked } = controlled(() => ({ "new-editor": true }));
    const store = installFlags({ adapter });
    publishAuth({ status: "loading" });
    const stop = connectFlags({
      launched: Promise.resolve(),
      invalidate: async () => {},
      subscribeAppState: () => () => {},
    });
    expect(asked).toEqual([]);
    expect(store.get("new-editor")).toBe(true);
    user.id = "ada";
    publishAuth({ status: "signedIn", userId: "ada" });
    await settle();
    expect(asked).toEqual([{ userId: "ada" }]);
    expect(store.get("new-editor")).toBe(true);
    stop();
  });

  it("clears the saved snapshot when the user changes, even if the new fetch fails", () => {
    const storage = memory({ "new-editor": true });
    storage.set("owner", "A");
    const adapter: FlagsAdapter = { name: "test", fetch: () => Promise.reject(new Error("offline")) };
    const store = createFlagStore({ adapter, storage, declaration: () => declaration, userId: () => "B" });
    void store.refresh().catch(() => {});
    expect(storage.saved()).toEqual({});
    expect(storage.getString("owner")).toBe("B");
  });
});

describe("adapters", () => {
  const response = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 503, json: async () => body });

  it("posthog posts the key and the user's id to /decide and returns its featureFlags", async () => {
    const fetcher = vi.fn(async () => response({ featureFlags: { "new-editor": true, checkout: "green" } }));
    const adapter = posthog({ apiKey: "phc_key", host: "https://eu.i.posthog.com/", fetch: fetcher });
    expect(await adapter.fetch({ userId: "ada" })).toEqual({ "new-editor": true, checkout: "green" });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, { method: string; body: string }];
    expect(url).toBe("https://eu.i.posthog.com/decide?v=3");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ api_key: "phc_key", distinct_id: "ada" });
  });

  it("posthog evaluates for an anonymous id while nobody is signed in", async () => {
    const fetcher = vi.fn(async () => response({}));
    await posthog({ apiKey: "k", fetch: fetcher }).fetch({ userId: undefined });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, { body: string }];
    expect(url).toBe("https://us.i.posthog.com/decide?v=3");
    expect(JSON.parse(init.body).distinct_id).toBe("anonymous");
  });

  it("growthbook asks for remote evaluation with the attributes and keeps each feature's evaluated value", async () => {
    const fetcher = vi.fn(async () =>
      response({
        features: { "new-editor": { defaultValue: true }, checkout: { defaultValue: "green" }, n: { defaultValue: 3 } },
      }),
    );
    const adapter = growthbook({ clientKey: "sdk-1", attributes: { plan: "pro" }, fetch: fetcher });
    expect(await adapter.fetch({ userId: "ada" })).toEqual({ "new-editor": true, checkout: "green" });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, { body: string }];
    expect(url).toBe("https://cdn.growthbook.io/api/eval/sdk-1");
    expect(JSON.parse(init.body)).toEqual({ attributes: { plan: "pro", id: "ada" } });
  });

  it.each([true, false])("growthbook preserves a __proto__ feature with value %s", async (value) => {
    const features = JSON.parse(`{"__proto__":{"defaultValue":${value}}}`);
    const adapter = growthbook({ clientKey: "sdk-1", fetch: async () => response({ features }) });
    const snapshot = await adapter.fetch({ userId: undefined });
    expect(Object.hasOwn(snapshot, "__proto__")).toBe(true);
    expect(snapshot["__proto__"]).toBe(value);
  });

  it("an adapter rejects when the provider answers with an error status", async () => {
    const adapter = posthog({ apiKey: "k", fetch: async () => response({}, false) });
    await expect(adapter.fetch({ userId: undefined })).rejects.toThrow("503");
  });
});

describe("routes", () => {
  beforeEach(() => {
    resetFlags();
    resetAppStates();
  });
  afterEach(() => resetFlags());

  /** `__root` with `flags`, a public `/` and a gated `/editor-v2` that renders the new editor. */
  function appWith(options: {
    storage: FlagStorage;
    answer?: () => Promise<FlagSnapshot> | FlagSnapshot;
    initialHref?: string;
  }) {
    configureFlagRuntime({ storage: () => options.storage, userId: () => undefined });
    registerFlagDeclaration(declaration);
    const { adapter, asked } = controlled(options.answer ?? never);
    const loads: string[] = [];
    const root = createRootRoute({ flags: { adapter } } as never);
    const home = createRoute({ getParentRoute: () => root, path: "/", component: () => "home" } as never);
    const editor = createRoute({
      getParentRoute: () => root,
      path: "editor-v2",
      flag: "new-editor",
      loader: () => void loads.push("editor"),
      component: () => "new editor",
      notFoundComponent: () => "editor not found",
    } as never);
    const router = createRouter({
      routeTree: root.addChildren([home, editor]),
      initialHref: options.initialHref ?? "/",
    } as never);
    return { router: router as unknown as AnyRouter, asked, loads, adapter };
  }

  it("a deep link to a route whose flag is off shows the not-found screen and never runs the loader", async () => {
    const { router, loads } = appWith({ storage: memory({ "new-editor": false }) });
    await settle();
    expect(await (router as never as { openUrl(url: string): Promise<boolean> }).openUrl("/editor-v2")).toBe(true);
    await settle();
    expect(render(router)).toContain("editor not found");
    expect(loads).toEqual([]);
  });

  it("a flag the provider never reported counts as off", async () => {
    const { router } = appWith({ storage: memory(), initialHref: "/editor-v2" });
    await settle();
    expect(render(router)).toContain("editor not found");
  });

  it("a cold start with the flag cached on opens the new editor with no not-found before the first fetch answers", async () => {
    const { router, asked } = appWith({ storage: memory({ "new-editor": true }), initialHref: "/editor-v2" });
    const shown: string[] = [];
    const stop = (router as never as { subscribe: (e: string, f: () => void) => () => void }).subscribe(
      "onResolved",
      () => void shown.push(render(router)),
    );
    await settle();
    stop();
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((html) => html.includes("new editor"))).toBe(true);
    // The fetch was asked for, and is still pending: the cache alone decided the first screen.
    expect(asked).toHaveLength(1);
  });

  it("turning the flag on after the app started reloads the gated route", async () => {
    let on = false;
    const { router } = appWith({
      storage: memory({ "new-editor": false }),
      initialHref: "/editor-v2",
      answer: () => ({ "new-editor": on }),
    });
    await settle();
    expect(render(router)).toContain("editor not found");
    on = true;
    reportAppState("main", "background");
    reportAppState("main", "active");
    // Router-core keeps a reloading match pending for its default pending time before it shows.
    await vi.waitFor(() => expect(render(router)).toContain("new editor"), { timeout: 4000 });
  });

  it("a change to a flag no route gates on does not reload the router, and a gated one does", async () => {
    let answer: FlagSnapshot = { "new-editor": true };
    const { router } = appWith({
      storage: memory({ "new-editor": true }),
      initialHref: "/editor-v2",
      answer: () => answer,
    });
    await settle();
    const invalidate = vi.spyOn(router, "invalidate");
    answer = { "new-editor": true, checkout: "green" };
    reportAppState("main", "background");
    reportAppState("main", "active");
    await settle();
    expect(invalidate).not.toHaveBeenCalled();
    answer = { "new-editor": false, checkout: "green" };
    reportAppState("main", "background");
    reportAppState("main", "active");
    await settle();
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("a route with a flag and no `flags` on __root fails with a message naming the flag", async () => {
    resetFlags();
    const root = createRootRoute();
    const gated = createRoute({
      getParentRoute: () => root,
      path: "editor-v2",
      flag: "new-editor",
      errorComponent: ({ error }: { error: unknown }) => (error as Error).message,
    } as never);
    const router = createRouter({ routeTree: root.addChildren([gated]), initialHref: "/editor-v2" } as never);
    await settle();
    expect(render(router as never)).toContain("but __root sets no `flags`");
  });

  describe("variant", () => {
    function experiment(cached: FlagSnapshot | undefined) {
      configureFlagRuntime({ storage: () => memory(cached), userId: () => undefined });
      registerFlagDeclaration(declaration);
      const root = createRootRoute({ flags: { adapter: controlled(never).adapter } } as never);
      const buy = createRoute({
        getParentRoute: () => root,
        path: "/",
        component: () => "buy (control)",
        variant: {
          experiment: "checkout",
          components: { green: () => "buy (green)", control: () => "buy (control!)" },
        },
      } as never);
      return createRouter({ routeTree: root.addChildren([buy]), initialHref: "/" } as never) as unknown as AnyRouter;
    }

    it("renders the screen of the assigned variant", async () => {
      const router = experiment({ checkout: "green" });
      await settle();
      expect(render(router)).toContain("buy (green)");
    });

    it("renders the route's own component while no variant is assigned", async () => {
      const router = experiment(undefined);
      await settle();
      expect(render(router)).toContain("buy (control)");
      expect(render(router)).not.toContain("green");
    });

    it("a slot router rebuilds the route from the options the app wrote, not the variant wrapper", () => {
      const component = () => "buy";
      const options = { variant: { experiment: "checkout", components: {} }, component, flag: "new-editor" };
      const compiled = withMiddleware(options) as typeof options & { beforeLoad: unknown };
      expect(compiled.component).not.toBe(component);
      const own = ownOptions(compiled);
      expect(own.component).toBe(component);
      expect(own.beforeLoad).toBeUndefined();
    });

    it("reports no exposure for an assigned variant that has no screen", async () => {
      configureFlagRuntime({ storage: () => memory({ checkout: "green" }), userId: () => undefined });
      registerFlagDeclaration(declaration);
      installFlags({ adapter: controlled(never).adapter });
      const seen: string[] = [];
      const stop = observeInstrumentation((event) => {
        if (event.type === "exposure") seen.push(event.variant);
      });
      const options = withVariant({
        variant: { experiment: "checkout", components: { control: () => "control" } },
        component: () => "own",
      });
      let renderer: ReturnType<typeof create> | undefined;
      await act(async () => {
        renderer = create(createElement(options.component));
      });
      expect(renderer!.toJSON()).toBe("own");
      expect(seen).toEqual([]);
      stop();
    });

    it("falls back without exposure for a prototype-named variant with no screen", async () => {
      configureFlagRuntime({ storage: () => memory({ checkout: "constructor" }), userId: () => undefined });
      registerFlagDeclaration({ checkout: ["constructor"] });
      installFlags({ adapter: controlled(never).adapter });
      const seen: string[] = [];
      const stop = observeInstrumentation((event) => {
        if (event.type === "exposure") seen.push(event.variant);
      });
      const options = withVariant({
        variant: { experiment: "checkout", components: {} },
        component: () => "own",
      });
      let renderer: ReturnType<typeof create> | undefined;
      try {
        await act(async () => {
          renderer = create(createElement(options.component));
        });
        expect(renderer!.toJSON()).toBe("own");
        expect(seen).toEqual([]);
      } finally {
        stop();
        await act(async () => renderer?.unmount());
      }
    });

    it("ignores a variant the declaration does not list", async () => {
      const router = experiment({ checkout: "purple" });
      await settle();
      expect(render(router)).toContain("buy (control)");
    });
  });
});

describe("refreshFlags", () => {
  afterEach(() => resetFlags());

  it("does nothing without flags on __root", async () => {
    resetFlags();
    await expect(refreshFlags()).resolves.toBeUndefined();
  });

  it("fetches again at once and resolves with the new values in", async () => {
    let answer: FlagSnapshot = { "new-editor": false };
    configureFlagRuntime({ storage: () => memory(), userId: () => "ada" });
    registerFlagDeclaration(declaration);
    const store = installFlags({ adapter: controlled(() => answer).adapter });
    await refreshFlags();
    expect(store.get("new-editor")).toBe(false);
    answer = { "new-editor": true };
    await refreshFlags();
    expect(store.get("new-editor")).toBe(true);
  });
});
