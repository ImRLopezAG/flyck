export interface SafeRead {
  readonly method: "GET" | "HEAD";
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  /** Use a fresh identity for each session or change of ambient credentials, including cookies. */
  readonly authScope: object;
}

type Subscriber = { finish: (success: boolean, value: unknown) => void };
type Flight = {
  key: string;
  request: SafeRead;
  controller: AbortController;
  subscribers: Set<Subscriber>;
};

function aborted() {
  return Object.assign(new Error("Read aborted"), { name: "AbortError" });
}

/** One transport per pool. Return immutable decoded data, never a consumable response stream. */
export function createReadPool<T>(load: (request: SafeRead, signal: AbortSignal) => Promise<T>) {
  const flights = new Set<Flight>();
  const scopes = new WeakMap<object, Map<string, Flight>>();
  function retire(flight: Flight) {
    if (!flights.delete(flight)) return false;
    scopes.get(flight.request.authScope)?.delete(flight.key);
    return true;
  }
  let disposed = false;
  function settle(flight: Flight, success: boolean, value: unknown) {
    retire(flight);
    for (const subscriber of flight.subscribers) subscriber.finish(success, value);
  }

  function read(input: SafeRead, signal?: AbortSignal): Promise<T> {
    if (disposed || signal?.aborted) return Promise.reject(aborted());
    const { method, url, authScope } = input;
    if ((method !== "GET" && method !== "HEAD") || !authScope || typeof authScope !== "object" || "body" in input) {
      return Promise.reject(new TypeError("Expected a scoped, bodyless GET or HEAD"));
    }
    // Headers instances and maps can hide credentials in non-enumerable storage.
    if (
      input.headers !== undefined &&
      (!input.headers || ![Object.prototype, null].includes(Object.getPrototypeOf(input.headers)))
    ) {
      return Promise.reject(new TypeError("Expected a plain header record"));
    }
    const headers = Object.freeze({ ...input.headers });
    if (typeof url !== "string" || Object.values(headers).some((value) => typeof value !== "string")) {
      return Promise.reject(new TypeError("Expected string URL and header values"));
    }
    // Hermes Headers keeps the last spelling of a case-insensitive name.
    // Sorting duplicate names would erase which credential the transport uses.
    const names = Object.keys(headers);
    if (new Set(names.map((name) => name.toLowerCase())).size !== names.length) {
      return Promise.reject(new TypeError("Expected unique header names ignoring case"));
    }
    // Compare structured tuples, never delimiter-joined strings. Keep credentials
    // only for the flight lifetime and outside public diagnostics.
    const key = JSON.stringify([method, url, Object.entries(headers).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))]);
    let scope = scopes.get(authScope);
    if (!scope) {
      scope = new Map();
      scopes.set(authScope, scope);
    }
    const existing = scope.get(key);
    const current: Flight = existing ?? {
      key,
      request: Object.freeze({ method, url, authScope, headers }),
      controller: new AbortController(),
      subscribers: new Set(),
    };
    if (!existing) {
      scope.set(key, current);
      flights.add(current);
    }
    const result = new Promise<T>((resolve, reject) => {
      const subscriber: Subscriber = {
        finish(success, value) {
          if (!current.subscribers.delete(subscriber)) return;
          signal?.removeEventListener("abort", cancel);
          if (success) resolve(value as T);
          else reject(value);
        },
      };
      function cancel() {
        subscriber.finish(false, signal?.reason ?? aborted());
        if (!current.subscribers.size && retire(current)) current.controller.abort();
      }
      current.subscribers.add(subscriber);
      signal?.addEventListener("abort", cancel, { once: true });
    });
    if (!existing) {
      try {
        void load(current.request, current.controller.signal).then(
          (value) => settle(current, true, value),
          (error) => settle(current, false, error),
        );
      } catch (error) {
        settle(current, false, error);
      }
    }
    return result;
  }

  return {
    read,
    get pending() {
      return flights.size;
    },
    dispose() {
      disposed = true;
      for (const flight of flights) {
        settle(flight, false, aborted());
        flight.controller.abort();
      }
    },
  };
}
