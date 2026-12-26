import { reportExposure } from "./exposure";
import type { FlagDeclaration, FlagSnapshot, FlagValue, FlagsAdapter } from "./types";

/** Where the last snapshot is kept for the next cold start; nitro-mmkv's `MMKV` fits. */
export interface FlagStorage {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
}

const CACHE_KEY = "snapshot";
/** Whose values `CACHE_KEY` holds; an empty string is signed out. */
const OWNER_KEY = "owner";

/** The default of an on/off flag is its declared value, and an undeclared flag is off. */
function defaultOf(declaration: FlagDeclaration, name: string): FlagValue {
  const declared = Object.hasOwn(declaration, name) ? declaration[name] : undefined;
  return typeof declared === "boolean" ? declared : false;
}

/** Keeps only values of the declared kind, so a provider cannot hand a screen an unknown variant. */
function accepted(declaration: FlagDeclaration, name: string, value: unknown): value is FlagValue {
  const declared = Object.hasOwn(declaration, name) ? declaration[name] : undefined;
  if (declared === undefined) return typeof value === "boolean" || typeof value === "string";
  if (typeof declared === "boolean") return typeof value === "boolean";
  return typeof value === "string" && declared.includes(value);
}

function sanitize(declaration: FlagDeclaration, input: unknown): FlagSnapshot {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return Object.create(null);
  const values: Record<string, FlagValue> = Object.create(null);
  for (const [name, value] of Object.entries(input)) if (accepted(declaration, name, value)) values[name] = value;
  return values;
}

function parse(text: string | undefined): unknown {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export interface FlagStoreOptions {
  adapter: FlagsAdapter;
  storage: FlagStorage;
  /**
   * The app's `src/flags.ts` declaration. Read on first use rather than when the store is
   * created, because the root route, which creates the store, is evaluated before the app entry
   * registers the declaration.
   */
  declaration: () => FlagDeclaration;
  /** The signed-in user's id at the moment of a fetch. */
  userId: () => string | undefined;
}

/**
 * The app's flag values. The cache is read when the store is created, before any router loads,
 * so the first screen already sees the values the last session saved. A fetch replaces them and
 * saves them for the next start. An experiment's variant is pinned once read, so the screen the
 * user is on never swaps variants mid-session; a changed assignment shows on the next cold start.
 */
export function createFlagStore(options: FlagStoreOptions) {
  const { adapter, storage } = options;
  const cached = parse(storage.getString(CACHE_KEY));
  let values: FlagSnapshot | undefined;
  const current = () => (values ??= sanitize(options.declaration(), cached));
  /** The user the held values belong to. A cache saved before owners were recorded is the current user's. */
  let owner = storage.getString(OWNER_KEY) ?? options.userId() ?? "";
  /** Counts identity changes, so an answer fetched for a previous user can be told apart. */
  let generation = 0;
  const pinned = new Map<string, string>();
  const exposed = new Set<string>();
  const listeners = new Set<(changed: readonly string[]) => void>();
  function notify(changed: readonly string[]) {
    if (changed.length === 0) return;
    for (const listener of Array.from(listeners)) {
      try {
        listener(changed);
      } catch (error) {
        console.error("flyck: a flag subscriber threw.", error);
      }
    }
  }
  let inflight: Promise<void> | undefined;

  /** Drops the previous user's values, pinned variants and exposures when the user has changed. */
  function followIdentity(identity: string) {
    if (identity === owner) return;
    const before = current();
    owner = identity;
    generation += 1;
    inflight = undefined;
    values = Object.create(null);
    pinned.clear();
    exposed.clear();
    // The saved snapshot is the previous user's; never offer it to anyone at the next start.
    storage.set(CACHE_KEY, "{}");
    storage.set(OWNER_KEY, identity);
    notify(Object.keys(before));
  }

  return {
    /** An on/off flag's value: the provider's, else the declared default. */
    get(name: string): FlagValue {
      return current()[name] ?? defaultOf(options.declaration(), name);
    },
    /**
     * An experiment's variant, or undefined while the provider has assigned none. The first
     * assignment read is kept for the session.
     */
    variant(name: string): string | undefined {
      const kept = pinned.get(name);
      if (kept !== undefined) return kept;
      const assigned = current()[name];
      if (typeof assigned !== "string") return undefined;
      pinned.set(name, assigned);
      return assigned;
    },
    /** Reports the experiment's exposure, once per session. */
    expose(experiment: string, variant: string) {
      if (exposed.has(experiment)) return;
      exposed.add(experiment);
      reportExposure({ experiment, variant, adapter: adapter.name });
    },
    /** Calls `listener` with the names whose value changed. Returns a function that stops. */
    subscribe(listener: (changed: readonly string[]) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /**
     * Fetches the flags for the signed-in user; concurrent callers for the same user share one
     * request. When the user has changed, the previous user's values are dropped, a new request
     * starts and the answer of the old one is discarded. A failure keeps the current values.
     */
    refresh(): Promise<void> {
      const identity = options.userId() ?? "";
      followIdentity(identity);
      if (inflight !== undefined) return inflight;
      const mine = generation;
      const request = (async () => {
        try {
          const before = current();
          const answer = await adapter.fetch({ userId: options.userId() });
          if (mine !== generation) return;
          const next = sanitize(options.declaration(), answer);
          storage.set(CACHE_KEY, JSON.stringify(next));
          storage.set(OWNER_KEY, identity);
          const changed = [...new Set([...Object.keys(before), ...Object.keys(next)])].filter(
            (name) => before[name] !== next[name],
          );
          values = next;
          notify(changed);
        } catch (error) {
          if (mine === generation && process.env.NODE_ENV !== "production") {
            console.warn("flyck: fetching flags failed.", error);
          }
        }
      })().finally(() => {
        if (inflight === request) inflight = undefined;
      });
      inflight = request;
      return request;
    },
  };
}

export type FlagStore = ReturnType<typeof createFlagStore>;
