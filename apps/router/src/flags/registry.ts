import { createFlagStore, type FlagStorage, type FlagStore } from "./store";
import type { FlagDeclaration, FlagsOptions } from "./types";

let declaration: FlagDeclaration = {};
let store: FlagStore | undefined;
let options: FlagsOptions | undefined;
let userId: () => string | undefined = () => undefined;
let storageFactory: (() => FlagStorage) | undefined;
/** Flags some route's `flag` option reads, so only their changes reload the router. */
const gated = new Set<string>();

/** Called by the app entry with the `src/flags.ts` declaration. */
export function registerFlagDeclaration(next: FlagDeclaration | undefined) {
  declaration = next ?? {};
}

/** Called by `nitro-router/flags` when it loads: where the cache lives and who the signed-in user is. */
export function configureFlagRuntime(runtime: { storage: () => FlagStorage; userId: () => string | undefined }) {
  storageFactory = runtime.storage;
  userId = runtime.userId;
}

/**
 * Called by `__root` when it sets `flags`. Reads the cache at once, so every route created or
 * loaded afterwards sees the values the last session saved.
 */
export function installFlags(next: FlagsOptions): FlagStore {
  if (store !== undefined && options === next) return store;
  if (storageFactory === undefined) {
    throw new Error("nitro-router: `flags` on __root needs its adapters imported from nitro-router/flags.");
  }
  options = next;
  store = createFlagStore({
    adapter: next.adapter,
    storage: storageFactory(),
    declaration: () => declaration,
    userId: () => userId(),
  });
  return store;
}

/** The installed store, or undefined when `__root` sets no `flags`. */
export const currentFlags = () => store;
export const currentFlagsOptions = () => options;

/** Records that a route gates on `name`. */
export function watchGatedFlag(name: string) {
  gated.add(name);
}
export const isGatedFlag = (name: string) => gated.has(name);

/** Forgets the installed store, the declaration and what is gated; for tests. */
export function resetFlags() {
  store = undefined;
  options = undefined;
  declaration = {};
  gated.clear();
}
