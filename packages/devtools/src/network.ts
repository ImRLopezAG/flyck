// Development network inspection: captures what the app fetches, answers exact mock rules and
// replays safe GETs the panel names by opaque capture ID.
//
// The runtime's fetch is nitro-networking's: it takes a string or `{ href }` (no Request objects),
// has no global Response, follows redirects natively and sends cookies unless `credentials` is
// `"omit"`. Mock responses are therefore plain objects shaped like its FetchResponse.
import {
  MAX_CAPTURES,
  MAX_NETWORK_URL,
  splitUrl,
  MAX_MOCKS,
  REPLAY_TIMEOUT_MS,
  displayUrl,
  matchKey,
  urlRisk,
  type NetworkCapture,
  type NetworkCommand,
  type NetworkMock,
  type NetworkReplay,
  type NetworkState,
} from "./networkProtocol";

/** Defined by the bundler: true in development, false in release builds. */
declare const __DEV__: boolean;

type Fetch = (input: any, init?: any) => Promise<any>;
interface FetchTarget {
  fetch?: Fetch;
}

export interface NetworkInspector {
  state(): NetworkState;
  run(command: NetworkCommand): void;
  dispose(): void;
}

export interface NetworkOptions {
  /** Whose `fetch` to wrap; the global object by default. */
  target?: FetchTarget;
  now?: () => number;
}

interface Mock extends NetworkMock {
  key: string;
  body: string;
}

/** A capture with what replay needs, kept only while it is replayable. */
interface Captured extends NetworkCapture {
  replayUrl?: string;
}

interface Owner {
  mocks: Mock[];
  record(capture: Captured): void;
  update(id: string, patch: Partial<NetworkCapture>): void;
  hit(mock: Mock): void;
}

interface Install {
  target: FetchTarget;
  original: Fetch;
  wrapped: Fetch;
  owners: Set<Owner>;
}

const installs = new Map<FetchTarget, Install>();
let counter = 0;
const opaqueId = () =>
  `${(++counter).toString(36)}${Math.floor(Math.random() * 36 ** 6)
    .toString(36)
    .padStart(6, "0")}`;

const isDevelopment = () => typeof __DEV__ !== "undefined" && __DEV__;
const defaultNow = () => (typeof performance === "object" ? performance.now() : Date.now());

function requestOf(input: unknown, init: Record<string, unknown> | undefined) {
  let url: string | undefined;
  let method: unknown = init?.method;
  let body = init?.body != null;
  if (typeof input === "string") url = input;
  else if (typeof input === "object" && input !== null) {
    const like = input as { href?: unknown; url?: unknown; method?: unknown; body?: unknown };
    url = typeof like.href === "string" ? like.href : typeof like.url === "string" ? like.url : undefined;
    method ??= like.method;
    body ||= like.body != null;
  }
  return { url, method: typeof method === "string" ? method.toUpperCase() : "GET", body };
}

function replayVerdict(method: string, url: string | undefined, body: boolean): NetworkCapture["replay"] {
  if (url === undefined || url.length > MAX_NETWORK_URL) return "unsupportedUrl";
  const risk = urlRisk(url);
  if (risk !== undefined) return risk;
  if (method !== "GET") return "unsafeMethod";
  if (body) return "hasBody";
  // Only retain simple pagination parameters. Any other value could be a signed
  // URL or personal data even if the parameter name looks innocuous.
  const query = splitUrl(url)?.query;
  if (query && !query.split("&").every((part) => /^(page|limit|offset)=[0-9]{1,8}$/i.test(part))) return "sensitive";
  return "allowed";
}

const abortError = (signal: { reason?: unknown }) => {
  if (signal.reason !== undefined) return signal.reason;
  const error = new Error("The operation was aborted.");
  error.name = "AbortError";
  return error;
};

/** A response shaped like nitro-networking's FetchResponse, for a mock rule. */
function mockResponse(mock: Mock, url: string, method: string) {
  const fields: [string, string][] = [
    ["content-type", mock.contentType],
    ["x-flyck-mock", mock.id],
  ];
  const HeadersClass = (globalThis as { Headers?: new (init: [string, string][]) => unknown }).Headers;
  const headers =
    typeof HeadersClass === "function"
      ? new HeadersClass(fields)
      : {
          get: (name: string) => fields.find(([key]) => key === name.toLowerCase())?.[1] ?? null,
          has: (name: string) => fields.some(([key]) => key === name.toLowerCase()),
          forEach: (callback: (value: string, name: string) => void) => fields.forEach(([k, v]) => callback(v, k)),
        };
  const text = method === "HEAD" ? "" : mock.body;
  const make = (): Record<string, unknown> => {
    let used = false;
    const read = <T>(convert: (text: string) => T) => {
      if (used) return Promise.reject(new TypeError("Response body has already been consumed."));
      used = true;
      try {
        return Promise.resolve(convert(text));
      } catch (error) {
        return Promise.reject(error);
      }
    };
    return {
      ok: mock.status >= 200 && mock.status < 300,
      status: mock.status,
      statusText: "",
      url,
      redirected: false,
      type: "basic",
      headers,
      body: null,
      get bodyUsed() {
        return used;
      },
      text: () => read((value) => value),
      json: () => read((value) => JSON.parse(value) as unknown),
      arrayBuffer: () => read((value) => new TextEncoder().encode(value).buffer),
      clone: () => {
        if (used) throw new TypeError("Response body has already been consumed.");
        return make();
      },
    };
  };
  return make();
}

function wrap(original: Fetch, owners: Set<Owner>, now: () => number): Fetch {
  return function (this: unknown, input: unknown, init?: Record<string, unknown>) {
    if (owners.size === 0) return original.call(this, input, init);
    const request = requestOf(input, init);
    const key = request.url === undefined ? undefined : matchKey(request.method, request.url);
    let mock: Mock | undefined;
    let mockOwner: Owner | undefined;
    if (key !== undefined)
      for (const owner of owners) {
        mock = owner.mocks.find((rule) => rule.key === key);
        if (mock !== undefined) {
          mockOwner = owner;
          break;
        }
      }
    const verdict = replayVerdict(request.method, request.url, request.body);
    const capture: Captured = {
      id: opaqueId(),
      method: request.method.slice(0, 16),
      url: request.url === undefined ? "(unsupported URL)" : displayUrl(request.url),
      at: Date.now(),
      state: "pending",
      replay: verdict,
      ...(mock !== undefined && { mockId: mock.id }),
      ...(verdict === "allowed" && { replayUrl: request.url!.split("#")[0] }),
    };
    for (const owner of owners) owner.record({ ...capture });
    const start = now();
    const settle = (patch: Partial<NetworkCapture>) => {
      for (const owner of owners) owner.update(capture.id, { ...patch, durationMs: now() - start });
    };
    if (mock !== undefined) {
      mockOwner!.hit(mock);
      const signal = init?.signal as { aborted?: boolean; reason?: unknown } | undefined;
      if (signal?.aborted === true) {
        settle({ state: "aborted" });
        return Promise.reject(abortError(signal));
      }
      settle({ state: mock.status < 400 ? "ok" : "httpError", status: mock.status });
      return Promise.resolve(mockResponse(mock, request.url!, request.method));
    }
    let pending: Promise<any>;
    try {
      pending = original.call(this, input, init);
    } catch (error) {
      settle({ state: "failed" });
      throw error;
    }
    return pending.then(
      (response: { ok?: unknown; status?: unknown }) => {
        settle({
          state: response?.ok === true ? "ok" : "httpError",
          ...(typeof response?.status === "number" && { status: response.status }),
        });
        return response;
      },
      (error: unknown) => {
        settle({ state: (error as { name?: unknown } | null)?.name === "AbortError" ? "aborted" : "failed" });
        throw error;
      },
    );
  };
}

/** Joins the shared wrapper of `target.fetch`; the last owner to leave restores the original. */
function join(target: FetchTarget, owner: Owner, now: () => number) {
  let install = installs.get(target);
  if (install === undefined || (target.fetch !== install.wrapped && install.owners.size === 0)) {
    const original = target.fetch!;
    const owners = new Set<Owner>();
    install = { target, original, wrapped: wrap(original, owners, now), owners };
    target.fetch = install.wrapped;
    installs.set(target, install);
  }
  const joined = install;
  joined.owners.add(owner);
  let left = false;
  return {
    original: joined.original,
    conflicts(key: string) {
      for (const other of joined.owners)
        if (other !== owner && other.mocks.some((mock) => mock.key === key)) return true;
      return false;
    },
    leave() {
      if (left) return;
      left = true;
      joined.owners.delete(owner);
      if (joined.owners.size > 0) return;
      // Leave a wrapper someone replaced since alone; with no owners it only passes requests through.
      if (joined.target.fetch === joined.wrapped) joined.target.fetch = joined.original;
      if (installs.get(joined.target) === joined) installs.delete(joined.target);
    },
  };
}

/**
 * Inspects the app's fetch for one owning window. Call it after the fetch profiler is installed so
 * its timings exclude mocks, and dispose it before releasing the profiler. Calls `publish` whenever
 * its state changes. Outside development, or without a global fetch, it does nothing.
 */
export function createNetwork(publish: () => void, options: NetworkOptions = {}): NetworkInspector {
  const target = options.target ?? (globalThis as FetchTarget);
  const now = options.now ?? defaultNow;
  const unavailable = !isDevelopment()
    ? "Network inspection runs in development only."
    : typeof target.fetch !== "function"
      ? "This runtime has no global fetch."
      : undefined;
  if (unavailable !== undefined)
    return {
      state: () => ({ unavailable, captures: [], mocks: [], dropped: 0 }),
      run() {},
      dispose() {},
    };

  let captures: Captured[] = [];
  let dropped = 0;
  let replay: NetworkReplay | undefined;
  let rejected: string | undefined;
  let replayAbort: (() => void) | undefined;
  let disposed = false;
  const owner: Owner = {
    mocks: [],
    record(capture) {
      captures.push(capture);
      if (captures.length > MAX_CAPTURES) {
        captures.splice(0, captures.length - MAX_CAPTURES);
        dropped++;
      }
      publish();
    },
    update(id, patch) {
      const capture = captures.find((entry) => entry.id === id);
      if (capture === undefined) return;
      Object.assign(capture, patch);
      publish();
    },
    hit(mock) {
      mock.hits++;
    },
  };
  const membership = join(target, owner, now);

  const reject = (reason: string) => {
    rejected = reason;
    publish();
  };

  function startReplay(captureId: string) {
    const deny = (reason: string) => {
      replay = { captureId, state: "denied", reason };
      publish();
    };
    if (replayAbort !== undefined) return reject("busy");
    const capture = captures.find((entry) => entry.id === captureId);
    if (capture === undefined) return deny("unknownCapture");
    if (capture.replay !== "allowed" || capture.replayUrl === undefined) return deny(capture.replay);
    // Checked again: the verdict is the wrapper's, the URL is what goes out.
    const risk = replayVerdict(capture.method, capture.replayUrl, false);
    if (risk !== "allowed") return deny(risk);
    const Controller = (globalThis as { AbortController?: new () => { signal: unknown; abort(): void } })
      .AbortController;
    const controller = typeof Controller === "function" ? new Controller() : undefined;
    let finished = false;
    const timer = setTimeout(() => {
      controller?.abort();
      finish({ state: "failed", reason: "timeout" });
    }, REPLAY_TIMEOUT_MS);
    const start = now();
    const finish = (result: Omit<NetworkReplay, "captureId" | "durationMs">) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      replayAbort = undefined;
      if (disposed) return;
      replay = { captureId, ...result, durationMs: now() - start };
      publish();
    };
    replayAbort = () => {
      controller?.abort();
      finish({ state: "failed", reason: "disposed" });
    };
    replay = { captureId, state: "running" };
    publish();
    let pending: Promise<any>;
    try {
      // The fetch beneath the wrapper: mock rules do not apply, and nothing is captured again.
      // No headers or body; `credentials: "omit"` turns native cookie handling off. Redirects are
      // refused where the runtime honours `redirect`; nitro-networking follows them natively, so a
      // redirected answer is reported without its status.
      pending = membership.original.call(target, capture.replayUrl, {
        method: "GET",
        headers: {},
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        ...(controller !== undefined && { signal: controller.signal }),
      });
    } catch {
      finish({ state: "failed", reason: "failed" });
      return;
    }
    Promise.resolve(pending).then(
      (response: { status?: unknown; redirected?: unknown; body?: { cancel?: () => unknown } | null }) => {
        // The body is never read or shown.
        try {
          void Promise.resolve(response?.body?.cancel?.()).catch(() => {});
        } catch {}
        if (response?.redirected === true) finish({ state: "denied", reason: "redirected" });
        else finish({ state: "done", ...(typeof response?.status === "number" && { status: response.status }) });
      },
      (error: unknown) =>
        finish({
          state: "failed",
          reason: (error as { name?: unknown } | null)?.name === "AbortError" ? "aborted" : "failed",
        }),
    );
  }

  return {
    state() {
      return {
        captures: captures.map(({ replayUrl: _url, ...capture }) => capture),
        mocks: owner.mocks.map(({ key: _key, body: _body, ...mock }) => mock),
        dropped,
        ...(replay !== undefined && { replay: { ...replay } }),
        ...(rejected !== undefined && { rejected }),
      };
    },
    run(command) {
      if (disposed) return;
      rejected = undefined;
      switch (command.action) {
        case "mock": {
          // The parser refuses these; a command built in code reaches here too.
          const risk = urlRisk(command.url);
          if (risk !== undefined) return reject(risk === "sensitive" ? "sensitiveUrl" : risk);
          const key = matchKey(command.method, command.url)!;
          if (membership.conflicts(key)) return reject("mockConflict");
          const existing = owner.mocks.findIndex((mock) => mock.key === key);
          if (existing === -1 && owner.mocks.length >= MAX_MOCKS) return reject("tooManyMocks");
          const mock: Mock = {
            id: opaqueId(),
            key,
            method: command.method,
            url: displayUrl(command.url),
            status: command.status,
            contentType: command.contentType,
            body: command.body,
            bodyLength: command.body.length,
            hits: 0,
          };
          if (existing === -1) owner.mocks.push(mock);
          else owner.mocks[existing] = mock;
          return publish();
        }
        case "unmock": {
          const index = owner.mocks.findIndex((mock) => mock.id === command.id);
          if (index === -1) return reject("unknownMock");
          owner.mocks.splice(index, 1);
          return publish();
        }
        case "clearMocks":
          owner.mocks.length = 0;
          return publish();
        case "clearCaptures":
          captures = [];
          dropped = 0;
          return publish();
        case "replay":
          return startReplay(command.captureId);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      replayAbort?.();
      membership.leave();
      owner.mocks.length = 0;
      captures = [];
      replay = undefined;
    },
  };
}
