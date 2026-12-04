// Router-core's serializer reads every well-known symbol when it loads, and Hermes leaves
// some undefined. This module must evaluate before `@tanstack/router-core`.
const wellKnownSymbols = [
  "asyncIterator",
  "hasInstance",
  "isConcatSpreadable",
  "iterator",
  "match",
  "matchAll",
  "replace",
  "search",
  "species",
  "split",
  "toPrimitive",
  "toStringTag",
  "unscopables",
] as const;

/** The well-known symbols and globals this runtime lacked and that were defined here. */
export const polyfilled: string[] = [];
for (const name of wellKnownSymbols) {
  if ((Symbol as unknown as Record<string, unknown>)[name] !== undefined) continue;
  Object.defineProperty(Symbol, name, { value: Symbol(`Symbol.${name}`) });
  polyfilled.push(name);
}

// In client mode router-core registers itself on `self`, which Hermes does not define.
const scope = globalThis as { self?: unknown };
if (scope.self === undefined) {
  scope.self = globalThis;
  polyfilled.push("self");
}

// Router-core models redirects as `Response` objects with `Headers`, and checks every thrown
// value with `instanceof Response`. Hermes has neither, so define the small part it uses.
const fetchScope = globalThis as { Headers?: unknown; Response?: unknown };
if (fetchScope.Headers === undefined) {
  fetchScope.Headers = class Headers {
    private values = new Map<string, string>();
    constructor(init?: Record<string, string> | Iterable<[string, string]>) {
      const entries = init === undefined ? [] : Symbol.iterator in init ? init : Object.entries(init);
      for (const [name, value] of entries as Iterable<[string, string]>) this.set(name, value);
    }
    get(name: string) {
      return this.values.get(name.toLowerCase()) ?? null;
    }
    set(name: string, value: string) {
      this.values.set(name.toLowerCase(), String(value));
    }
    has(name: string) {
      return this.values.has(name.toLowerCase());
    }
    forEach(callback: (value: string, name: string) => void) {
      this.values.forEach(callback);
    }
  };
  polyfilled.push("Headers");
}
if (fetchScope.Response === undefined) {
  fetchScope.Response = class Response {
    readonly status: number;
    readonly headers: unknown;
    constructor(
      readonly body: unknown = null,
      init: { status?: number; headers?: unknown } = {},
    ) {
      this.status = init.status ?? 200;
      this.headers = init.headers;
    }
  };
  polyfilled.push("Response");
}
