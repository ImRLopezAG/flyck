import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createNetwork } from "./network";
import {
  MAX_CAPTURES,
  MAX_MOCK_BODY,
  MAX_MOCKS,
  REPLAY_TIMEOUT_MS,
  displayUrl,
  matchKey,
  parseNetwork,
  splitUrl,
  urlRisk,
  type NetworkCommand,
} from "./networkProtocol";

type Call = { input: unknown; init: Record<string, any> | undefined };

/** A fetch whose answers the test controls. */
function fakeTarget(answer: (call: Call) => Promise<any> = () => Promise.resolve({ ok: true, status: 200 })) {
  const calls: Call[] = [];
  const original = vi.fn((input: unknown, init?: Record<string, any>) => {
    calls.push({ input, init });
    return answer({ input, init });
  });
  return { target: { fetch: original as (input: any, init?: any) => Promise<any> }, original, calls };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const mock = (overrides: Partial<Extract<NetworkCommand, { action: "mock" }>> = {}): NetworkCommand => ({
  type: "network",
  action: "mock",
  method: "GET",
  url: "https://api.example.com/notes?page=1",
  status: 200,
  contentType: "application/json",
  body: '{"notes":[1]}',
  ...overrides,
});

beforeEach(() => vi.stubGlobal("__DEV__", true));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("network inspector lifecycle", () => {
  it("does nothing outside development", () => {
    vi.stubGlobal("__DEV__", false);
    const { target, original } = fakeTarget();
    const network = createNetwork(() => {}, { target });
    expect(target.fetch).toBe(original);
    expect(network.state().unavailable).toMatch(/development/);
    network.run(mock());
    expect(network.state().mocks).toEqual([]);
  });

  it("reports a runtime without fetch instead of failing", () => {
    const network = createNetwork(() => {}, { target: {} });
    expect(network.state().unavailable).toMatch(/no global fetch/);
  });

  it("shares one wrapper across owning windows and restores fetch when the last leaves", async () => {
    const { target, original } = fakeTarget();
    const first = createNetwork(() => {}, { target });
    const wrapped = target.fetch;
    expect(wrapped).not.toBe(original);
    const second = createNetwork(() => {}, { target });
    expect(target.fetch).toBe(wrapped);

    await target.fetch("https://api.example.com/a");
    expect(first.state().captures).toHaveLength(1);
    expect(second.state().captures).toHaveLength(1);
    expect(first.state().captures[0]!.id).toBe(second.state().captures[0]!.id);

    first.run(mock());
    second.run(mock());
    expect(second.state()).toMatchObject({ rejected: "mockConflict", mocks: [] });
    first.dispose();
    first.dispose();
    second.run(mock());
    expect(second.state().mocks).toHaveLength(1);
    expect(target.fetch).toBe(wrapped);
    expect(first.state().captures).toEqual([]);
    second.dispose();
    expect(target.fetch).toBe(original);

    const third = createNetwork(() => {}, { target });
    expect(target.fetch).not.toBe(original);
    third.dispose();
    expect(target.fetch).toBe(original);
  });

  it("leaves a fetch that replaced its wrapper alone, and the orphaned wrapper passes through", async () => {
    const { target, original, calls } = fakeTarget();
    const network = createNetwork(() => {}, { target });
    const wrapped = target.fetch;
    const replacement = vi.fn((input: unknown, init?: unknown) => wrapped(input, init));
    target.fetch = replacement;
    network.dispose();
    expect(target.fetch).toBe(replacement);
    await target.fetch("https://api.example.com/a");
    expect(calls).toHaveLength(1);
    expect(original).toHaveBeenCalledTimes(1);
  });

  it("drops the mocks of a disposed window, so a reconnect starts clean", async () => {
    const { target, calls } = fakeTarget();
    const network = createNetwork(() => {}, { target });
    network.run(mock());
    network.dispose();
    const next = createNetwork(() => {}, { target });
    await target.fetch("https://api.example.com/notes?page=1");
    expect(calls).toHaveLength(1);
    expect(next.state().mocks).toEqual([]);
    next.dispose();
  });
});

describe("network captures", () => {
  it("records outcome and timing without headers, bodies, query values or identifiers", async () => {
    let time = 100;
    const { target } = fakeTarget(() => {
      time += 42;
      return Promise.resolve({ ok: false, status: 404 });
    });
    const publish = vi.fn();
    const network = createNetwork(publish, { target, now: () => time });
    await target.fetch("https://API.example.com/users/12345/notes/me@example.com?q=secret+text&page=2#frag", {
      headers: { authorization: "Bearer abc" },
    });
    const [capture] = network.state().captures;
    expect(capture).toMatchObject({
      method: "GET",
      url: "https://api.example.com/users/:id/notes/:id?q=•&page=•",
      state: "httpError",
      status: 404,
      durationMs: 42,
      replay: "sensitive",
    });
    expect(JSON.stringify(network.state())).not.toMatch(/secret|Bearer|12345|me@example/);
    expect(publish).toHaveBeenCalled();
    network.dispose();
  });

  it("marks failures, aborts and requests it may not replay", async () => {
    const abort = Object.assign(new Error("stop"), { name: "AbortError" });
    const { target } = fakeTarget(({ input }) =>
      input === "https://x.dev/fail"
        ? Promise.reject(new TypeError("offline"))
        : input === "https://x.dev/abort"
          ? Promise.reject(abort)
          : Promise.resolve({ ok: true, status: 201 }),
    );
    const network = createNetwork(() => {}, { target });
    await expect(target.fetch("https://x.dev/fail")).rejects.toThrow("offline");
    await expect(target.fetch("https://x.dev/abort")).rejects.toBe(abort);
    await target.fetch("https://x.dev/notes", { method: "post", body: "{}" });
    await target.fetch({ href: "https://x.dev/search?token=abc" });
    await target.fetch("https://user:pw@x.dev/a");
    await target.fetch("file:///etc/passwd");
    await target.fetch("https://x.dev/upload", { method: "GET", body: "x" });
    expect(network.state().captures.map((capture) => [capture.state, capture.replay])).toEqual([
      ["failed", "allowed"],
      ["aborted", "allowed"],
      ["ok", "unsafeMethod"],
      ["ok", "sensitive"],
      ["ok", "sensitive"],
      ["ok", "unsupportedUrl"],
      ["ok", "hasBody"],
    ]);
    expect(network.state().captures[4]!.url).toBe("https://x.dev/a");
    network.dispose();
  });

  it("keeps only the latest captures and counts what it dropped", async () => {
    const { target } = fakeTarget();
    const network = createNetwork(() => {}, { target });
    for (let index = 0; index < MAX_CAPTURES + 5; index++) await target.fetch(`https://x.dev/${index}`);
    expect(network.state().captures).toHaveLength(MAX_CAPTURES);
    expect(network.state().dropped).toBe(5);
    expect(network.state().captures[0]!.url).toBe("https://x.dev/5");
    network.run({ type: "network", action: "clearCaptures" });
    expect(network.state()).toMatchObject({ captures: [], dropped: 0 });
    network.dispose();
  });
});

describe("network mocks", () => {
  it("answers only the exact method and URL, ignoring the fragment, without touching the network", async () => {
    const { target, calls } = fakeTarget();
    const network = createNetwork(() => {}, { target });
    network.run(mock());
    const response = await target.fetch("https://API.example.com/notes?page=1#top");
    expect(calls).toHaveLength(0);
    expect(response).toMatchObject({ ok: true, status: 200, redirected: false, url: expect.any(String) });
    expect(response.headers.get("content-type")).toBe("application/json");
    const copy = response.clone();
    expect(await response.json()).toEqual({ notes: [1] });
    await expect(response.text()).rejects.toThrow(/consumed/);
    expect(await copy.text()).toBe('{"notes":[1]}');

    await target.fetch("https://api.example.com/notes?page=2");
    await target.fetch("https://api.example.com/notes?page=1", { method: "POST" });
    await target.fetch("https://api.example.com/notes");
    expect(calls).toHaveLength(3);

    const state = network.state();
    expect(state.mocks).toEqual([expect.objectContaining({ method: "GET", status: 200, bodyLength: 13, hits: 1 })]);
    expect(state.mocks[0]).not.toHaveProperty("body");
    expect(state.captures[0]).toMatchObject({ mockId: state.mocks[0]!.id, state: "ok", status: 200 });
    network.dispose();
  });

  it("reports an error status, an empty HEAD body and an aborted signal like a real fetch", async () => {
    const { target } = fakeTarget();
    const network = createNetwork(() => {}, { target });
    network.run(mock({ status: 503, contentType: "text/plain", body: "down" }));
    network.run(mock({ method: "HEAD", body: "" }));
    const error = await target.fetch("https://api.example.com/notes?page=1");
    expect(error).toMatchObject({ ok: false, status: 503 });
    expect(await error.text()).toBe("down");
    const head = await target.fetch("https://api.example.com/notes?page=1", { method: "HEAD" });
    expect(await head.text()).toBe("");
    const controller = new AbortController();
    controller.abort();
    await expect(
      target.fetch("https://api.example.com/notes?page=1", { signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(network.state().captures.map((capture) => capture.state)).toEqual(["httpError", "ok", "aborted"]);
    network.dispose();
  });

  it("bounds the rules, replaces a rule for the same request and removes them on request", () => {
    const { target } = fakeTarget();
    const network = createNetwork(() => {}, { target });
    for (let index = 0; index < MAX_MOCKS; index++) network.run(mock({ url: `https://x.dev/${index}` }));
    network.run(mock({ url: "https://x.dev/0", status: 500 }));
    expect(network.state().mocks).toHaveLength(MAX_MOCKS);
    expect(network.state().rejected).toBeUndefined();
    network.run(mock({ url: "https://x.dev/extra" }));
    expect(network.state()).toMatchObject({ rejected: "tooManyMocks" });
    expect(network.state().mocks).toHaveLength(MAX_MOCKS);

    network.run({ type: "network", action: "unmock", id: network.state().mocks[0]!.id });
    expect(network.state().mocks).toHaveLength(MAX_MOCKS - 1);
    network.run({ type: "network", action: "unmock", id: "gone" });
    expect(network.state().rejected).toBe("unknownMock");
    network.run({ type: "network", action: "clearMocks" });
    expect(network.state().mocks).toEqual([]);
    network.dispose();
  });

  it("refuses credentials in a mock built in code, past the parser", () => {
    const { target } = fakeTarget();
    const network = createNetwork(() => {}, { target });
    network.run(mock({ url: "https://user:pw@x.dev/a" }));
    expect(network.state()).toMatchObject({ mocks: [], rejected: "sensitiveUrl" });
    network.run(mock({ url: "https://x.dev/a?api_key=1" }));
    expect(network.state().rejected).toBe("sensitiveUrl");
    network.dispose();
  });
});

describe("network replay", () => {
  it("replays a captured GET without headers, body or cookies, past mocks and captures", async () => {
    const cancel = vi.fn();
    const { target, calls } = fakeTarget(() => Promise.resolve({ ok: true, status: 200, body: { cancel } }));
    let time = 0;
    const network = createNetwork(() => {}, { target, now: () => time });
    await target.fetch("https://x.dev/notes?page=2", {
      headers: { authorization: "Bearer abc" },
      credentials: "include",
    });
    const id = network.state().captures[0]!.id;
    network.run(mock({ url: "https://x.dev/notes?page=2" }));
    network.run({ type: "network", action: "replay", captureId: id });
    expect(network.state().replay).toEqual({ captureId: id, state: "running" });
    time = 30;
    await settle();
    expect(calls).toHaveLength(2);
    expect(calls[1]!.input).toBe("https://x.dev/notes?page=2");
    expect(calls[1]!.init).toMatchObject({
      method: "GET",
      headers: {},
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
    });
    expect(calls[1]!.init).not.toHaveProperty("body");
    expect(cancel).toHaveBeenCalled();
    expect(network.state().replay).toEqual({ captureId: id, state: "done", status: 200, durationMs: 30 });
    expect(network.state().captures).toHaveLength(1);
    network.dispose();
  });

  it("denies unknown, unsafe, sensitive and concurrent replays without sending anything", async () => {
    let resolve: (value: unknown) => void = () => {};
    const { target, calls } = fakeTarget(({ init }) =>
      init?.credentials === "omit"
        ? new Promise((done) => (resolve = done))
        : Promise.resolve({ ok: true, status: 200 }),
    );
    const network = createNetwork(() => {}, { target });
    await target.fetch("https://x.dev/notes", { method: "DELETE" });
    await target.fetch("https://x.dev/search?session=1");
    await target.fetch("https://x.dev/ok");
    const [unsafe, sensitive, ok] = network.state().captures.map((capture) => capture.id);
    const replay = (captureId: string) => network.run({ type: "network", action: "replay", captureId });

    replay("nope");
    expect(network.state().replay).toMatchObject({ state: "denied", reason: "unknownCapture" });
    replay(unsafe!);
    expect(network.state().replay).toMatchObject({ state: "denied", reason: "unsafeMethod" });
    replay(sensitive!);
    expect(network.state().replay).toMatchObject({ state: "denied", reason: "sensitive" });
    expect(calls).toHaveLength(3);

    replay(ok!);
    replay(ok!);
    replay(ok!);
    expect(network.state()).toMatchObject({ replay: { state: "running" }, rejected: "busy" });
    expect(calls).toHaveLength(4);
    resolve({ ok: true, status: 204 });
    await settle();
    network.dispose();
  });

  it("withholds a redirected answer and times out a silent server", async () => {
    vi.useFakeTimers();
    const signals: { aborted: boolean }[] = [];
    const { target } = fakeTarget(({ input, init }) => {
      if (init?.credentials !== "omit") return Promise.resolve({ ok: true, status: 200 });
      if (input === "https://x.dev/moved") return Promise.resolve({ ok: true, status: 200, redirected: true });
      signals.push(init.signal);
      return new Promise(() => {});
    });
    const network = createNetwork(() => {}, { target });
    await target.fetch("https://x.dev/moved");
    await target.fetch("https://x.dev/slow");
    const [moved, slow] = network.state().captures.map((capture) => capture.id);
    network.run({ type: "network", action: "replay", captureId: moved! });
    await vi.advanceTimersByTimeAsync(0);
    expect(network.state().replay).toMatchObject({ state: "denied", reason: "redirected" });
    expect(network.state().replay).not.toHaveProperty("status");

    network.run({ type: "network", action: "replay", captureId: slow! });
    await vi.advanceTimersByTimeAsync(REPLAY_TIMEOUT_MS);
    expect(network.state().replay).toMatchObject({ state: "failed", reason: "timeout" });
    expect(signals[0]!.aborted).toBe(true);
    network.dispose();
  });

  it("aborts a running replay on dispose and publishes nothing after", async () => {
    const signals: { aborted: boolean }[] = [];
    const { target } = fakeTarget(({ init }) => {
      if (init?.credentials !== "omit") return Promise.resolve({ ok: true, status: 200 });
      signals.push(init.signal);
      return new Promise(() => {});
    });
    const publish = vi.fn();
    const network = createNetwork(publish, { target });
    await target.fetch("https://x.dev/slow");
    network.run({ type: "network", action: "replay", captureId: network.state().captures[0]!.id });
    const before = publish.mock.calls.length;
    network.dispose();
    expect(signals[0]!.aborted).toBe(true);
    network.run({ type: "network", action: "replay", captureId: "x" });
    await settle();
    expect(publish.mock.calls.length).toBe(before);
    expect(network.state().replay).toBeUndefined();
  });
});

describe("network protocol", () => {
  it("parses well-formed commands and refuses malformed or sensitive ones", () => {
    expect(parseNetwork(mock())).toEqual(mock());
    expect(parseNetwork({ type: "network", action: "replay", captureId: "abc123" })).toEqual({
      type: "network",
      action: "replay",
      captureId: "abc123",
    });
    expect(parseNetwork({ type: "network", action: "clearMocks", extra: 1 })).toEqual({
      type: "network",
      action: "clearMocks",
    });
    for (const bad of [
      null,
      "network",
      { type: "network" },
      { type: "network", action: "eval" },
      { type: "overlay", action: "clearMocks" },
      { type: "network", action: "replay", captureId: "../x" },
      { type: "network", action: "replay", captureId: 1 },
      { type: "network", action: "unmock" },
      { ...mock(), method: "CONNECT" },
      { ...mock(), status: 101 },
      { ...mock(), status: 200.5 },
      { ...mock(), contentType: "text/html" },
      { ...mock(), body: "x".repeat(MAX_MOCK_BODY + 1) },
      { ...mock(), method: "HEAD", body: "x" },
      { ...mock(), url: "javascript:alert(1)" },
      { ...mock(), url: "https://user:pw@x.dev/" },
      { ...mock(), url: "https://x.dev/?accessToken=1" },
      { ...mock(), url: `https://x.dev/${"a".repeat(3000)}` },
    ])
      expect(parseNetwork(bad)).toBeUndefined();
  });

  it("classifies URL risks and keys mocks on method and URL without fragment", () => {
    expect(urlRisk("https://x.dev/a?page=1")).toBeUndefined();
    expect(urlRisk("http://localhost:8080/a")).toBeUndefined();
    expect(urlRisk("ftp://x.dev/a")).toBe("unsupportedUrl");
    expect(urlRisk("/relative")).toBe("unsupportedUrl");
    expect(urlRisk("https://x.dev/reset/short-secret")).toBe("sensitive");
    expect(displayUrl("https://x.dev/reset/short-secret")).toBe("https://x.dev/:private");
    expect(displayUrl("file:///private/path")).toBe("(unsupported URL)");
    for (const key of ["token", "id_token", "client_secret", "password", "apiKey", "sig", "code", "X-Amz-Signature"])
      expect(urlRisk(`https://x.dev/a?${key}=1`)).toBe("sensitive");
    expect(matchKey("get", "HTTPS://X.dev/a?b=1#c")).toBe("GET https://x.dev/a?b=1");
    expect(matchKey("GET", "https://x.dev")).toBe("GET https://x.dev/");
    expect(displayUrl("https://u:p@x.dev/550e8400-e29b-41d4-a716-446655440000?a=1")).toBe("https://x.dev/:private?a=•");
  });

  it("withholds a URL nested in a path segment, and refuses to mock or replay it", () => {
    const withCredentials = `https://img.dev/proxy/${encodeURIComponent("https://u:hunter2zq@origin.dev/a.png")}`;
    const withQuery = `https://img.dev/proxy/${encodeURIComponent("https://origin.dev/a.png?email=jane%40x.com&q=hunter2zq")}`;
    for (const url of [withCredentials, withQuery]) {
      expect(displayUrl(url)).toBe("https://img.dev/proxy/:id");
      expect(urlRisk(url)).toBe("sensitive");
    }
    // Ordinary URLs show as before.
    expect(displayUrl("https://x.dev/users/12345/avatar.png")).toBe("https://x.dev/users/:id/avatar.png");
    expect(displayUrl("https://u:pw@X.dev/a/b?q=hunter2zq#frag")).toBe("https://x.dev/a/b?q=•");
    expect(displayUrl("https://x.dev/a/jane.doe%40example.com/b")).toBe("https://x.dev/a/:id/b");
    expect(urlRisk("https://x.dev/users/12345/avatar.png?size=2")).toBeUndefined();
  });

  it("shows, mocks and replays ordinary segments that hold @ or =", () => {
    for (const url of [
      "https://discord.com/api/users/@me",
      "https://registry.npmjs.org/@scope/pkg",
      "https://registry.npmjs.org/@scope%2Fpkg",
      "https://x.dev/files/YWJj=",
    ]) {
      expect(displayUrl(url)).toBe(url);
      expect(urlRisk(url)).toBeUndefined();
    }
  });

  it("withholds a nested URL that was encoded more than once", () => {
    for (const nested of ["https://u:hunter2zq@origin.dev/a.png", "https://origin.dev/a.png?q=hunter2zq"]) {
      const twice = encodeURIComponent(encodeURIComponent(nested));
      for (const segment of [twice, encodeURIComponent(twice)]) {
        const url = `https://img.dev/proxy/${segment}`;
        expect(displayUrl(url)).toBe("https://img.dev/proxy/:id");
        expect(urlRisk(url)).toBe("sensitive");
      }
    }
  });

  it("withholds the user info of a nested URL written without encoding", () => {
    const url = "https://img.dev/proxy/https://u:hunter2zq@origin.dev/a.png";
    expect(displayUrl(url)).not.toContain("hunter2zq");
    expect(urlRisk(url)).toBe("sensitive");
    expect(urlRisk("https://web.archive.org/web/2020/https://example.com/a")).toBe("sensitive");
  });

  it.each([
    "https://internal.example/a/b",
    "url=https://internal.example/a/b",
    "https://internal.example/@me",
    "http://internal.example:8080/@me",
    "CuStOm+v1.2-x://internal.example:8080/a/b",
    "http:/internal.example/a/b",
    "ab://internal.example/a/b",
    "ab://files/a/b",
    "ftp:/internal.example/a/b",
    "http%3A/internal.example/a/b",
    "http:%2Finternal.example/a/b",
    "http:%5Cinternal.example/a/b",
    "http:%5C%5Cinternal.example/a/b",
    "http:/%5Cinternal.example/a/b",
    "ht%09tp://internal.example/a/b",
  ])("withholds %s in a path with no credentials or query", async (nested) => {
    const url = `https://img.dev/proxy/${nested}`;
    const { target, calls } = fakeTarget();
    const network = createNetwork(() => {}, { target });
    try {
      await target.fetch(url);
      const capture = network.state().captures[0]!;
      expect(capture).toMatchObject({ url: "https://img.dev/proxy/:id", replay: "sensitive" });
      network.run({ type: "network", action: "replay", captureId: capture.id });
      expect(network.state().replay).toMatchObject({ state: "denied", reason: "sensitive" });
      expect(calls).toHaveLength(1);
      expect(parseNetwork(mock({ url }))).toBeUndefined();
    } finally {
      network.dispose();
    }
  });

  it("withholds a nested URL written with backslashes, which URL parsers read as slashes", () => {
    for (const nested of [
      "https:%5C%5Cu:hunter2zq@origin.dev%2Fa",
      "https:%5c%5cu:hunter2zq@origin.dev",
      "https:%255C%255Cu:hunter2zq@origin.dev%252Fa",
    ]) {
      expect(displayUrl(`https://img.dev/proxy/${nested}`)).toBe("https://img.dev/proxy/:id");
      expect(urlRisk(`https://img.dev/proxy/${nested}`)).toBe("sensitive");
    }
  });
  it("withholds a nested URL whose authority holds an encoded slash", () => {
    for (const nested of [
      "https://u:hunter2zq@origin.dev%2Fa",
      "https://u:hunter2zq%40origin.dev%2fa",
      "https://u:hunter2zq%2Fx@origin.dev/a",
      "https:/%2Fu:hunter2zq@origin.dev/a",
      "https:%2F/u:hunter2zq@origin.dev:8443/a",
      "https:/u:hunter2zq%2Fx@origin.dev/a",
    ]) {
      expect(displayUrl(`https://img.dev/proxy/${nested}`)).toBe("https://img.dev/proxy/:id");
      expect(displayUrl(`https://img.dev/${nested}`)).toBe("https://img.dev/:id");
      expect(urlRisk(`https://img.dev/proxy/${nested}`)).toBe("sensitive");
    }
  });

  it("withholds user info after a double slash without a scheme", () => {
    for (const nested of ["/u:hunter2zq%2Fx@origin.dev/a", "%2Fu:hunter2zq@origin.dev/a"]) {
      expect(displayUrl(`https://img.dev/proxy/${nested}`)).not.toContain("hunter2zq");
      expect(urlRisk(`https://img.dev/proxy/${nested}`)).toBe("sensitive");
    }
  });

  it("withholds every segment from where the nested URL starts", () => {
    const encoded = encodeURIComponent("https://origin.dev/a?q=1");
    expect(displayUrl(`https://img.dev/proxy/${encoded}/hunter2zq`)).toBe("https://img.dev/proxy/:id");
    expect(displayUrl("https://img.dev/proxy/https://origin.dev/a%3Fq=1/hunter2zq")).toBe("https://img.dev/proxy/:id");
  });

  it("withholds a nested URL however deeply it is encoded", () => {
    for (const nested of ["https://u:hunter2zq@origin.dev/a.png", "https://origin.dev?q=hunter2zq"]) {
      let segment = nested;
      for (let depth = 1; depth <= 12; depth++) {
        segment = encodeURIComponent(segment);
        expect(displayUrl(`https://img.dev/proxy/${segment}`)).toBe("https://img.dev/proxy/:id");
        expect(urlRisk(`https://img.dev/proxy/${segment}`)).toBe("sensitive");
      }
    }
  });

  it("withholds an encoded nested URL beside text that does not decode", () => {
    const nested = "https%253a%252F%252fu%253Ahunter2zq%2540origin.dev%252Fa";
    // A literal `%`, and an escape that is not UTF-8.
    for (const prefix of ["%25", "%25zz", "%25FF"]) {
      expect(displayUrl(`https://img.dev/proxy/${prefix}${nested}`)).toBe("https://img.dev/proxy/:id");
      expect(urlRisk(`https://img.dev/proxy/${prefix}${nested}`)).toBe("sensitive");
    }
  });

  it("shows and replays ordinary paths with a double slash, a literal % or an @ in a nested path", () => {
    for (const url of [
      "https://img.dev/proxy/images//@me",
      "https://x.dev/discount/100%25off",
      "https://web.archive.org/web/example.com/@me",
      "https://web.archive.org/web/example.com:8080/@me",
    ]) {
      expect(displayUrl(url)).toBe(url);
      expect(urlRisk(url)).toBeUndefined();
    }
  });

  it.each(["/a:b/c", "/files/http/readme", "/time/12:30", "/a%3Ab/c", "/v1%3Aread%2Ffiles"])(
    "shows and replays the ordinary path %s",
    (path) => {
      const url = `https://x.dev${path}`;
      expect(displayUrl(url)).toBe(url);
      expect(urlRisk(url)).toBeUndefined();
    },
  );

  it.each([
    "C:/Users/a",
    "C:/report.pdf",
    "C:/internal.dev",
    "c:%5CUsers%5Ca.b%5Cx",
    "C://Users/a",
    "c%3A%2FUsers/a",
    "a//b",
    "files//v2/list",
    "versions//123.456.789.000/list",
    "a1:/internal.example/a/b",
    "root:/Reports/report.pdf:/content",
    "root:/report.pdf:/content",
    "v1:/items",
    "docs:/guide",
    "folder%3A%2Ffile",
  ])("shows and replays the ordinary or drive path %s", (path) => {
    const url = `https://img.dev/proxy/${path}`;
    expect(displayUrl(url)).toBe(url);
    expect(urlRisk(url)).toBeUndefined();
  });

  it.each([
    "//internal.dev/a",
    "/internal.DEV:8080/a",
    "//localhost:8080/a",
    "//192.168.0.1/a",
    "//[::1]:443/a",
    "//[2001:db8::1]/a",
    "//readme.md",
    "%2F%2Finternal.dev%2Fa",
    "%2Finternal.dev/a",
    "%252F%252Flocalhost/a",
    "%5C%5Cinternal.dev%5Ca",
    "/%5Clocalhost/a",
  ])("withholds the protocol-relative path %s", (path) => {
    const url = `https://img.dev/proxy/${path}`;
    expect(displayUrl(url)).toBe("https://img.dev/proxy/:id");
    expect(urlRisk(url)).toBe("sensitive");
    expect(parseNetwork(mock({ url }))).toBeUndefined();
  });

  it.each([
    "/proxy%2F%2Fu%3Apw%40internal.dev%2Fa",
    "/proxy/C:%2F%2Fu%3Apw%40internal.dev%2Fa",
    "/proxy/C:/u:p@internal.dev/a",
    "/proxy///u@internal.dev/a",
    "/proxy/C://u@internal.dev/a",
    "/proxy/%252F%252Finternal.dev./a",
    "/proxy/%2F%2Finternal.dev%00",
    "/proxy///internal.dev./a",
    "/proxy///in%00ter%20nal.dev/a",
    "/proxy///in%25C2%25A0ter%E2%80%89nal.dev/a",
    "/proxy///internal.dev.:8080/a",
    "/proxy/C://internal.dev/a",
    "/proxy///internal.dev/a%3Fq=1",
  ])("withholds all of the nested authority in %s", (path) => {
    const url = `https://img.dev${path}`;
    expect(displayUrl(url)).toMatch(/\/:id$/);
    expect(urlRisk(url)).toBe("sensitive");
    expect(parseNetwork(mock({ url }))).toBeUndefined();
  });

  it("never exposes or enables a URL withheld by the frozen HEAD classifier", async () => {
    const baseline = (() => {
      const MAX_NETWORK_URL = 2048;

      /** Query names that suggest a credential: these fragments anywhere, or these names exactly. */
      const SENSITIVE_PART =
        /token|secret|passw|pwd|auth|session|api[_-]?key|access[_-]?key|private[_-]?key|signature|credential|jwt|bearer|otp|nonce|cookie/i;
      const SENSITIVE_NAME = /^(?:key|sig|sid|code|pass|pin|ssn)$/i;
      const isSensitiveKey = (key: string) => SENSITIVE_PART.test(key) || SENSITIVE_NAME.test(key);

      /** `scheme://authority path ?query`, without a fragment; undefined for anything else. */
      function splitUrl(
        url: string,
      ): { scheme: string; authority: string; path: string; query: string | undefined } | undefined {
        if (url.length > MAX_NETWORK_URL || /[\s\\]/.test(url)) return undefined;
        const match = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(?:\?([^#]*))?(?:#.*)?$/i.exec(url);
        if (match === null) return undefined;
        return { scheme: match[1]!.toLowerCase(), authority: match[2]!, path: match[3]!, query: match[4] };
      }

      const queryKeys = (query: string | undefined) =>
        query === undefined || query === ""
          ? []
          : query.split("&").map((pair) => {
              const key = pair.split("=")[0]!;
              try {
                return decodeURIComponent(key.replaceAll("+", " "));
              } catch {
                return key;
              }
            });

      /**
       * Why a URL may not be mocked or replayed, or undefined when it may: only http(s), no user info in
       * the authority, and no query parameter whose name suggests a credential.
       */
      function urlRisk(url: string): "unsupportedUrl" | "sensitive" | undefined {
        const parts = splitUrl(url);
        if (parts === undefined || (parts.scheme !== "http" && parts.scheme !== "https") || parts.authority === "")
          return "unsupportedUrl";
        if (parts.authority.includes("@") || privatePath(parts.path) || nestedStart(parts.path) !== -1)
          return "sensitive";
        if (queryKeys(parts.query).some(isSensitiveKey)) return "sensitive";
        return undefined;
      }

      const isPrivatePart = (part: string) =>
        isSensitiveKey(part) || /^(?:reset|recover|verify|invite|eyJ[\w-]+\.|[a-z0-9_-]{24,})/i.test(part);

      /** Whether the path names a credential, as its server reads it or once every layer of encoding is off. */
      function privatePath(path: string) {
        let decoded: string;
        try {
          decoded = decodeURIComponent(path);
        } catch {
          return true;
        }
        return [decoded, decodeSegment(decoded)].some((text) => text.split("/").some(isPrivatePart));
      }

      /**
       * The segment with its ASCII escapes decoded until none is left, since a proxy behind a proxy
       * encodes its URL again. Every delimiter is ASCII, so a literal `%` or an escape that is not UTF-8
       * cannot keep one hidden. Each round shortens the text, which `MAX_NETWORK_URL` bounds.
       */
      const decodeSegment = (segment: string) => {
        let current = segment;
        for (;;) {
          const next = current.replace(/%([0-7][0-9a-f])/gi, (_, hex: string) =>
            String.fromCharCode(parseInt(hex, 16)),
          );
          if (next === current) return current;
          current = next;
        }
      };

      /**
       * A URI whose scheme alone says it holds a contact, inline data or a script. URL parsers skip the
       * whitespace and control characters before a scheme. Other `name:value` segments are ordinary, as
       * in `/v1:batchGet`.
       */
      const PRIVATE_SCHEME = /(?:^|\/)[\s\p{Cc}]*(?:mailto|tel|sms|data|javascript):/iu;

      /**
       * The first path segment of a nested URL, query or fragment that must stay hidden like the outer
       * URL's credentials and query values, or -1. Nested means encoded into a segment, such as a proxy's
       * `/proxy/https%3A%2F%2Fu%3Apw%40origin.dev%2Fa.png`, or written across segments with user info
       * after its `scheme://`, or a contact, data or script URI such as `/open/tel:+15551234567`. `@` and
       * `=` alone are ordinary, as in `/users/@me`. A nested URL written without encoding, user info or a
       * query stays visible on purpose, as in `/web/2020/https://example.com/a`.
       */
      function nestedStart(path: string): number {
        // URL parsers read a backslash as a slash, so a nested URL can be written with either.
        const segments = path.split("/").map((segment) => decodeSegment(segment).replaceAll("\\", "/"));
        let ahead = "";
        const nested = segments.findIndex((segment) => {
          const authority = segment.replace(/^\/+/, "");
          const lead = ahead + segment.slice(0, segment.length - authority.length);
          ahead += `${segment}/`;
          return (
            /\/\/|[?#]|:\/[^]*@/.test(segment) ||
            // URL parsers drop tabs and newlines anywhere, even inside the scheme.
            PRIVATE_SCHEME.test(segment.replace(/[\t\n\r]/g, "")) ||
            // Proxies collapse `//`, so one slash after the scheme counts. Without a scheme, only a password tells.
            (/:\/+$/.test(lead) && authority.includes("@")) ||
            (lead.endsWith("//") && /:[^]*@/.test(authority))
          );
        });
        if (nested === -1) return -1;
        // The scheme may sit in an earlier segment than the part that gave the URL away.
        const scheme = segments.findIndex((segment) => /:(?:\/|$)/.test(segment));
        return scheme === -1 ? nested : Math.min(scheme, nested);
      }

      const IDENTIFIER =
        /^(?:\d{4,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,}|[A-Za-z0-9_-]{24,}|[^@/]+@[^@/]+)$/i;

      /** A URL fit to show: origin and path with identifier-like segments as `:id`, and query values withheld. */
      function displayUrl(url: string): string {
        const parts = splitUrl(url);
        if (parts === undefined || !["http", "https"].includes(parts.scheme)) return "(unsupported URL)";
        const host = parts.authority.includes("@")
          ? parts.authority.slice(parts.authority.lastIndexOf("@") + 1)
          : parts.authority;
        const segments = parts.path.split("/");
        const nested = nestedStart(parts.path);
        const shown = (nested === -1 ? segments : segments.slice(0, nested)).map((segment) =>
          IDENTIFIER.test(decodeSegment(segment)) ? ":id" : segment,
        );
        if (nested !== -1) shown.push(":id");
        const path = privatePath(parts.path) ? "/:private" : shown.join("/");
        const keys = queryKeys(parts.query);
        const query =
          keys.length === 0
            ? ""
            : `?${keys.map((key) => `${/^[a-z][a-z0-9_-]{0,23}$/i.test(key) ? key : "…"}=•`).join("&")}`;
        return `${parts.scheme}://${host.toLowerCase()}${path || "/"}${query}`.slice(0, 512);
      }

      function replayVerdict(method: string, url: string | undefined, body: boolean) {
        if (url === undefined || url.length > MAX_NETWORK_URL) return "unsupportedUrl";
        const risk = urlRisk(url);
        if (risk !== undefined) return risk;
        if (method !== "GET") return "unsafeMethod";
        if (body) return "hasBody";
        // Only retain simple pagination parameters. Any other value could be a signed
        // URL or personal data even if the parameter name looks innocuous.
        const query = splitUrl(url)?.query;
        if (query && !query.split("&").every((part) => /^(page|limit|offset)=[0-9]{1,8}$/i.test(part)))
          return "sensitive";
        return "allowed";
      }

      return { splitUrl, urlRisk, displayUrl, replayVerdict };
    })();
    const urls = new Set([
      "http://",
      "ftp://img.dev/proxy///internal.dev/a",
      "https://u:pw@img.dev/proxy///internal.dev/a",
      "https://img.dev/discount/100%25off",
      "https://img.dev/discount/%FF",
      "https://img.dev/files/12345/avatar",
      "https://img.dev/files/jane%40example.com/avatar",
      "https://img.dev/proxy/files\\to%00ken\\sample",
      "https://img.dev/proxy/%252F%252Finternal.dev./a",
      "https://img.dev/proxy%2F%2Fu%3Apw%40internal.dev%2Fa",
      "https://img.dev/proxy/C:%2F%2Fu%3Apw%40internal.dev%2Fa",
      "https://img.dev/proxy/C:/report.pdf",
      "https://img.dev/proxy/C:/internal.dev",
      "https://img.dev/proxy/C://Users/a",
      "https://img.dev/proxy/c:\\Users\\a.b\\x",
      "https://img.dev/discount/ab%25zz",
      "https://img.dev/v1:batchGet/?token=page",
    ]);
    for (const host of ["internal.dev", "LoCaLhOsT", "192.168.0.1", "[2001:db8::1]", "ordinary"]) {
      for (const port of ["", ":8080"]) {
        for (const dot of ["", "."]) {
          for (const userInfo of ["", "u@", "u:pw@"]) {
            for (const control of ["", "\0", "\t"]) {
              for (const slash of ["/", "\\"]) {
                for (const prefix of ["", "HtTpS:", "C:", "outer/https:"]) {
                  const nested = prefix + slash.repeat(2) + userInfo + host + dot + control + port + slash + "a";
                  const encoded = encodeURIComponent(nested);
                  const query = control === "\t" ? "?page=2" : control === "\0" ? "?q=word" : "";
                  for (const spelling of [nested, encoded, encodeURIComponent(encoded)]) {
                    urls.add("https://IMG.dev/proxy/" + spelling + query);
                  }
                }
              }
            }
          }
        }
      }
    }
    expect(urls.size).toBeGreaterThan(4_000);
    const target = { fetch: async (_url: string) => ({ ok: true, status: 200 }) };
    const network = createNetwork(() => {}, { target });
    try {
      for (const url of urls) {
        const previous = baseline.urlRisk(url);
        const previousDisplay = baseline.displayUrl(url);
        expect(Boolean(splitUrl(url)), url).toBe(Boolean(baseline.splitUrl(url)));
        if (previous !== undefined) {
          expect(urlRisk(url), url).toBe(previous);
          expect(parseNetwork(mock({ url })), url).toBeUndefined();
        }
        const shown = displayUrl(url);
        if (shown !== previousDisplay) {
          const [shownPath, shownQuery] = shown.split("?");
          const [previousPath, previousQuery] = previousDisplay.split("?");
          const redaction = /\/:(?:id|private)$/.exec(shownPath!);
          expect(redaction, url).not.toBeNull();
          expect(previousPath!.startsWith(shownPath!.slice(0, redaction!.index + 1)), url).toBe(true);
          expect(shownQuery, url).toBe(previousQuery);
        }
        await target.fetch(url);
        const capture = network.state().captures[0]!;
        expect(capture.url, url).toBe(shown);
        const priorReplay = baseline.replayVerdict("GET", url, false);
        if (priorReplay !== "allowed") expect(capture.replay, url).toBe(priorReplay);
        network.run({ type: "network", action: "clearCaptures" });
      }
    } finally {
      network.dispose();
    }
  });

  it.each([
    "https://img.dev/proxy/files\\to%00ken\\sample",
    "https://img.dev/proxy/c:\\Users\\a.b\\x",
    "https://img.dev/proxy/\\\\internal.dev\\a",
    "https://img.dev\\@other.dev/files",
    "https://img.dev/files?q=a\\b",
  ])("keeps literal-backslash URLs unsupported (%s)", (url) => {
    expect(displayUrl(url)).toBe("(unsupported URL)");
    expect(urlRisk(url)).toBe("unsupportedUrl");
    expect(parseNetwork(mock({ url }))).toBeUndefined();
  });

  it("withholds a private path however deeply it is encoded", () => {
    for (const path of ["reset/hunter2zq", "a/token", `a/${"k3y".repeat(9)}`, "invite-hunter2zq"]) {
      let encoded = path.replace(/[aeiou]/, (vowel) => `%${vowel.charCodeAt(0).toString(16)}`).replaceAll("/", "%2F");
      for (let depth = 1; depth <= 12; depth++) {
        expect(displayUrl(`https://x.dev/${encoded}`)).toBe("https://x.dev/:private");
        expect(urlRisk(`https://x.dev/${encoded}`)).toBe("sensitive");
        encoded = encodeURIComponent(encoded);
      }
    }
    // Private after one round, though a further round would eat into the word.
    expect(displayUrl("https://x.dev/%252credential")).toBe("https://x.dev/:private");
    for (const url of ["https://x.dev/files/my%2520notes.txt", "https://x.dev/caf%25C3%25A9/menu"]) {
      expect(displayUrl(url)).toBe(url);
      expect(urlRisk(url)).toBeUndefined();
    }
  });

  it("withholds a contact, data or script URI in a path segment", () => {
    for (const uri of [
      "tel:+15551234567",
      "mailto:a@b.co",
      "MailTo:a@b.co",
      "sms:+15551234567",
      "data:text/plain,hunter2zq",
      "javascript:alert(1)",
      " tel:+15551234567",
      "java\nscript:alert(1)",
    ]) {
      let segment = uri.replaceAll(" ", "%20").replaceAll("\n", "%0A");
      for (let depth = 0; depth <= 3; depth++) {
        expect(displayUrl(`https://x.dev/open/${segment}`)).toBe("https://x.dev/open/:id");
        expect(displayUrl(`https://x.dev/open/${segment}/more`)).toBe("https://x.dev/open/:id");
        expect(urlRisk(`https://x.dev/open/${segment}`)).toBe("sensitive");
        segment = encodeURIComponent(segment);
      }
    }
    expect(displayUrl("https://x.dev/open%2Ftel:+15551234567")).toBe("https://x.dev/:id");
  });

  it("shows and replays ordinary segments that hold a colon", () => {
    for (const path of [
      "v1:batchGet",
      "sha256:abc",
      "users:lookup",
      "metadata:lookup",
      "hotel:rooms",
      "sms/inbox",
      "data",
      "telephone%3Aus",
    ]) {
      expect(displayUrl(`https://x.dev/${path}`)).toBe(`https://x.dev/${path}`);
      expect(urlRisk(`https://x.dev/${path}`)).toBeUndefined();
    }
  });

  it("judges the longest nested escape quickly", () => {
    const url = `https://x.dev/%${"25".repeat(1000)}`;
    const start = performance.now();
    displayUrl(url);
    urlRisk(url);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
