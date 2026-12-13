import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  installFetchProfiler,
  observePerf,
  perfActive,
  profileFetch,
  profileNavigations,
  recordPerf,
  resetPerf,
  sampleRuntimeMetrics,
  sanitizePerf,
  sanitizeRouteId,
  type PerfSample,
} from "./perf";
import { startupMark } from "../router/instrumentation";

beforeEach(() => {
  vi.stubGlobal("__DEV__", true);
  resetPerf();
});
afterEach(() => {
  resetPerf();
  vi.unstubAllGlobals();
});

function collect() {
  const samples: PerfSample[] = [];
  const stop = observePerf((sample) => samples.push(sample));
  return { samples, stop };
}

/** A router stand-in with the two lifecycle events the profiler uses. */
function fakeRouter() {
  const handlers = { onBeforeNavigate: new Set<(e: any) => void>(), onResolved: new Set<(e: any) => void>() };
  const router = {
    state: { matches: [] as { routeId: string; status: string }[] },
    subscribe(event: "onBeforeNavigate" | "onResolved", listener: (e: any) => void) {
      handlers[event].add(listener);
      return () => {
        handlers[event].delete(listener);
      };
    },
    start(state?: unknown) {
      for (const handler of handlers.onBeforeNavigate) handler({ toLocation: { state, href: "/secret?token=1" } });
    },
    resolve(matches: { routeId: string; status: string }[]) {
      router.state.matches = matches;
      for (const handler of handlers.onResolved) handler({ toLocation: { state: {}, href: "/x" } });
    },
    listeners: () => handlers.onBeforeNavigate.size + handlers.onResolved.size,
  };
  return router;
}

describe("perf stream lifecycle", () => {
  it("is dormant without observers and inactive in release builds", () => {
    expect(perfActive()).toBe(false);
    recordPerf({ kind: "query", source: "js", operation: "query", outcome: "ok", durationMs: 1, waitMs: 0 });
    const { samples, stop } = collect();
    expect(samples).toEqual([]);
    expect(perfActive()).toBe(true);
    stop();
    stop();
    expect(perfActive()).toBe(false);

    vi.stubGlobal("__DEV__", false);
    const release = collect();
    expect(perfActive()).toBe(false);
    recordPerf({ kind: "query", source: "js", operation: "run", outcome: "ok", durationMs: 1, waitMs: 0 });
    startupMark("firstDraw");
    expect(release.samples).toEqual([]);
    release.stop();
  });

  it("replays startup marks recorded before an inspector connects, one per mark", () => {
    startupMark("bundleLoad");
    startupMark("bundleLoad");
    recordPerf({ kind: "startup", source: "native", mark: "processToFirstDraw", durationMs: 420 });
    const { samples, stop } = collect();
    expect(samples.map((s) => s.kind === "startup" && `${s.source}:${s.mark}`)).toEqual([
      "js:bundleLoad",
      "native:processToFirstDraw",
    ]);
    stop();
  });

  it("isolates a failing observer and keeps delivering to the rest", () => {
    const bad = observePerf(() => {
      throw new Error("observer bug");
    });
    const { samples, stop } = collect();
    recordPerf({ kind: "query", source: "js", operation: "exec", outcome: "ok", durationMs: 2, waitMs: 0 });
    expect(samples).toHaveLength(1);
    expect(samples[0]?.id).toBeGreaterThan(0);
    bad();
    stop();
  });
});

describe("perf privacy", () => {
  it("copies only typed fields, drops malformed samples and closes labels", () => {
    const leaky = {
      kind: "network",
      source: "js",
      method: "get",
      outcome: "ok",
      status: 200,
      durationMs: 12.3456,
      url: "https://api.example.com/users/42?token=secret",
      headers: { authorization: "Bearer x" },
    };
    expect(sanitizePerf(leaky)).toEqual({
      kind: "network",
      source: "js",
      method: "OTHER",
      outcome: "ok",
      status: 200,
      durationMs: 12.35,
    });
    expect(
      sanitizePerf({ kind: "query", operation: "SELECT * FROM users", outcome: "ok", durationMs: 1 }),
    ).toBeUndefined();
    expect(
      sanitizePerf({ kind: "render", label: "UserProfileOf alice", phase: "mount", actualMs: 1, baseMs: 1 }),
    ).toBeUndefined();
    expect(sanitizePerf({ kind: "navigation", routeId: "/a", outcome: "ok", durationMs: 1 })).toBeUndefined();
    expect(sanitizePerf({ kind: "query", operation: "query", outcome: "ok", durationMs: Number.NaN })).toBeUndefined();
    expect(sanitizePerf({ kind: "query", operation: "query", outcome: "ok", durationMs: -1 })).toBeUndefined();
    expect(sanitizePerf({ kind: "startup", source: "js", mark: "processToFirstDraw", durationMs: 1 })).toBeUndefined();
    expect(sanitizePerf({ kind: "memory", metric: "processMemory", bytes: 1 })).toBeUndefined();
    expect(sanitizePerf({ kind: "custom", payload: "x" })).toBeUndefined();
    expect(sanitizePerf(null)).toBeUndefined();
  });

  it("keeps route patterns and replaces identifiers and non-patterns", () => {
    expect(sanitizeRouteId("/notes/$id")).toBe("/notes/$id");
    expect(sanitizeRouteId("/users/12345")).toBe("/users/(id)");
    expect(sanitizeRouteId("/f/0f8fa1b2-3c4d-5e6f-7a8b-9c0d1e2f3a4b")).toBe("/f/(id)");
    expect(sanitizeRouteId("/search?q=alice@example.com")).toBe("(unknown)");
    expect(sanitizeRouteId("x".repeat(500))).toBe("(unknown)");
    expect(sanitizeRouteId(42)).toBe("(unknown)");
  });

  it("never emits a URL, query or credential from a profiled request", async () => {
    const { samples, stop } = collect();
    const fetchImpl = profileFetch(async (_input: unknown, _init?: unknown) => ({ ok: true, status: 201 }));
    await fetchImpl("https://api.example.com/users/42?token=secret", {
      method: "post",
      headers: { authorization: "Bearer abc" },
      body: "password=hunter2",
    });
    const text = JSON.stringify(samples);
    for (const secret of ["example.com", "token", "secret", "Bearer", "hunter2", "/users"])
      expect(text).not.toContain(secret);
    expect(samples[0]).toMatchObject({ kind: "network", method: "POST", outcome: "ok", status: 201 });
    stop();
  });
});

describe("navigation profiling", () => {
  it("reports resolved, redirect, notFound, error and cancelled navigations, then stops", () => {
    const { samples, stop } = collect();
    const router = fakeRouter();
    const stopProfiling = profileNavigations(router);

    router.start();
    router.resolve([
      { routeId: "__root__", status: "success" },
      { routeId: "/notes/$id", status: "success" },
    ]);
    router.start();
    router.start({ __nitroRedirect: true });
    router.resolve([{ routeId: "/login", status: "success" }]);
    router.start();
    router.resolve([{ routeId: "/users/77", status: "notFound" }]);
    router.start();
    router.resolve([{ routeId: "/broken", status: "error" }]);
    router.start();
    router.start();
    router.resolve([{ routeId: "/winner", status: "success" }]);
    router.start();
    stopProfiling();
    stopProfiling();

    const navigations = samples.filter((s) => s.kind === "navigation");
    expect(navigations.map((s) => [s.outcome, s.routeId])).toEqual([
      ["resolved", "/notes/$id"],
      ["redirect", "/login"],
      ["notFound", "/users/(id)"],
      ["error", "/broken"],
      ["cancelled", "(pending)"],
      ["resolved", "/winner"],
      ["cancelled", "(pending)"],
    ]);
    expect(router.listeners()).toBe(0);
    for (const sample of navigations) expect(sample.durationMs).toBeGreaterThanOrEqual(0);
    stop();
  });

  it("records nothing while nobody observes", () => {
    const router = fakeRouter();
    const stopProfiling = profileNavigations(router);
    router.start();
    const { samples, stop } = collect();
    router.resolve([{ routeId: "/a", status: "success" }]);
    expect(samples.filter((s) => s.kind === "navigation")).toEqual([]);
    stopProfiling();
    stop();
  });
});

describe("network profiling", () => {
  it("distinguishes success, HTTP errors, aborts and failures, and rethrows", async () => {
    const { samples, stop } = collect();
    const abort = Object.assign(new Error("aborted"), { name: "AbortError" });
    const responses = [
      () => Promise.resolve({ ok: true, status: 200 }),
      () => Promise.resolve({ ok: false, status: 503 }),
      () => Promise.reject(abort),
      () => Promise.reject(new TypeError("Network request failed")),
    ];
    const fetchImpl = profileFetch((_input: unknown, _init?: unknown) => responses.shift()!());
    await fetchImpl(new Request("https://a.test/", { method: "DELETE" }));
    await fetchImpl("https://a.test/");
    await expect(fetchImpl("https://a.test/")).rejects.toBe(abort);
    await expect(fetchImpl("https://a.test/")).rejects.toThrow("Network request failed");
    expect(samples.map((s) => s.kind === "network" && [s.method, s.outcome, s.status])).toEqual([
      ["DELETE", "ok", 200],
      ["GET", "httpError", 503],
      ["GET", "aborted", undefined],
      ["GET", "failed", undefined],
    ]);
    stop();
  });

  it("installs once for nested holders and restores the original after the last release", async () => {
    const original = vi.fn(async () => ({ ok: true, status: 204 }));
    const target: { fetch?: any } = { fetch: original };
    const first = installFetchProfiler(target);
    const second = installFetchProfiler(target);
    expect(target.fetch).not.toBe(original);
    first();
    first();
    expect(target.fetch).not.toBe(original);
    second();
    expect(target.fetch).toBe(original);

    // Someone replaced the wrapper meanwhile: releasing leaves theirs in place.
    const release = installFetchProfiler(target);
    const theirs = vi.fn();
    target.fetch = theirs;
    release();
    expect(target.fetch).toBe(theirs);
  });

  it("does not wrap fetch in release builds", () => {
    vi.stubGlobal("__DEV__", false);
    const original = vi.fn();
    const target = { fetch: original };
    installFetchProfiler(target)();
    expect(target.fetch).toBe(original);
  });
});

describe("runtime metrics", () => {
  it("reports the Hermes JS heap and marks native frame and process memory unavailable", () => {
    const { samples, stop } = collect();
    sampleRuntimeMetrics({ getInstrumentedStats: () => ({ js_heapSize: 1_048_576 }) });
    sampleRuntimeMetrics(undefined);
    expect(samples.map((s) => [s.kind, s.source, "metric" in s ? s.metric : undefined])).toEqual([
      ["memory", "js", "jsHeap"],
      ["unavailable", "native", "processMemory"],
      ["unavailable", "native", "frameTime"],
      ["unavailable", "js", "jsHeap"],
      ["unavailable", "native", "processMemory"],
      ["unavailable", "native", "frameTime"],
    ]);
    stop();
  });
});

it("skips unavailable reports on periodic heap samples", () => {
  const { samples, stop } = collect();
  sampleRuntimeMetrics({ getInstrumentedStats: () => ({ js_heapSize: 10 }) }, false);
  sampleRuntimeMetrics(undefined, false);
  expect(samples.map((s) => s.kind)).toEqual(["memory"]);
  stop();
});
