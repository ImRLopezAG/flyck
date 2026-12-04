import { useSyncExternalStore } from "react";
import { loadHybrid } from "../native/hybrid";
import type { DurableStore } from "../specs/DurableStore.nitro";
import { networkState, subscribeNetwork } from "./network";

/** How many changes wait to be sent, how many gave up, and when one last reached the server. */
export interface SyncStatus {
  pending: number;
  failed: number;
  /** Milliseconds since the epoch; undefined until a change has synced. */
  lastSyncedAt: number | undefined;
}

const INITIAL: SyncStatus = { pending: 0, failed: 0, lastSyncedAt: undefined };

let status: SyncStatus = INITIAL;
const listeners = new Set<() => void>();

const syncStatus = () => status;

/** Merges `change` into the sync status and tells `useSyncStatus` readers, only when it changed. */
export function reportSyncStatus(change: Partial<SyncStatus>) {
  const next = { ...status, ...change };
  if (next.pending === status.pending && next.failed === status.failed && next.lastSyncedAt === status.lastSyncedAt) {
    return;
  }
  status = next;
  for (const listener of Array.from(listeners)) listener();
}

/** Forgets the sync status; for tests. */
export function resetSyncStatus() {
  status = INITIAL;
  listeners.clear();
}

/**
 * The state of changes waiting to sync: `pending` mutations made offline and not sent yet,
 * `failed` ones that gave up after their retries, and `lastSyncedAt` of the latest one that
 * reached the server.
 */
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => void listeners.delete(onChange);
    },
    syncStatus,
    syncStatus,
  );
}

/** A string store that survives the app being killed. */
export interface MutationStorage {
  getItem(key: string): string | undefined | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const STORAGE_KEY = "nitro-router.offline-mutations";
/** Mutations made offline share this scope, so Query replays them one at a time, in the order made. */
export const OFFLINE_SCOPE = "nitro-router/offline";
/** How many times a replayed mutation retries before it counts as failed. */
const RETRIES = 5;
const retryDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, 30_000);

let storage: MutationStorage | undefined;

/**
 * Replaces where paused mutations are kept, which is nitro-router's native store by default.
 * Call it before the router is created, for example to use nitro-mmkv.
 */
export function setMutationStorage(next: MutationStorage | undefined) {
  storage = next;
}

function defaultStorage(): MutationStorage {
  const native = loadHybrid<DurableStore>("DurableStore");
  if (native !== undefined) {
    return {
      getItem: (key) => native.getItem(key),
      setItem: (key, value) => native.setItem(key, value),
      removeItem: (key) => native.removeItem(key),
    };
  }
  // Without the native module nothing survives a kill, but offline mutations still wait in memory.
  const memory = new Map<string, string>();
  return {
    getItem: (key) => memory.get(key),
    setItem: (key, value) => void memory.set(key, value),
    removeItem: (key) => void memory.delete(key),
  };
}

// The slice of TanStack Query's client this reads, so nitro-router does not import query-core.
interface MutationState {
  status: string;
  isPaused: boolean;
  variables: unknown;
  submittedAt: number;
}

interface MutationLike {
  options: { mutationKey?: readonly unknown[]; scope?: { id: string }; meta?: Record<string, unknown> };
  state: MutationState;
}

interface MutationCacheLike {
  getAll(): MutationLike[];
  subscribe(
    listener: (event: { type: string; mutation?: MutationLike; action?: { type: string } }) => void,
  ): () => void;
  build(client: unknown, options: Record<string, unknown>, state?: MutationState): MutationLike;
}

export interface OfflineQueryClient {
  getMutationCache(): MutationCacheLike;
  getDefaultOptions(): { mutations?: Record<string, unknown> } & Record<string, unknown>;
  setDefaultOptions(options: Record<string, unknown>): void;
  resumePausedMutations(): Promise<unknown>;
}

interface Saved {
  mutationKey: readonly unknown[];
  scope?: { id: string };
  meta?: Record<string, unknown>;
  state: MutationState;
}

const isOfflineMutation = (mutation: MutationLike) => mutation.options.scope?.id === OFFLINE_SCOPE;

function connect(client: OfflineQueryClient, store: MutationStorage): () => void {
  const cache = client.getMutationCache();
  const original = client.getDefaultOptions().mutations;
  const replayOptions = { retry: RETRIES, retryDelay };

  // Mutations created while offline get the shared scope and retry settings; online ones keep
  // the app's own, so they still run in parallel.
  const applyDefaults = (offline: boolean) => {
    const defaults = client.getDefaultOptions();
    client.setDefaultOptions({
      ...defaults,
      mutations: offline ? { ...original, scope: { id: OFFLINE_SCOPE }, ...replayOptions } : original,
    });
  };

  const refresh = () => {
    const all = cache.getAll();
    reportSyncStatus({
      pending: all.filter((mutation) => mutation.state.isPaused).length,
      failed: all.filter((mutation) => isOfflineMutation(mutation) && mutation.state.status === "error").length,
    });
  };

  let written: string | undefined;
  const persist = () => {
    const saved: Saved[] = cache
      .getAll()
      // A mutation without a key cannot be rebuilt after a kill, because its function is not stored.
      .filter((mutation) => mutation.state.isPaused && mutation.options.mutationKey !== undefined)
      .sort((a, b) => a.state.submittedAt - b.state.submittedAt)
      .map((mutation) => ({
        mutationKey: mutation.options.mutationKey!,
        scope: mutation.options.scope,
        meta: mutation.options.meta,
        state: mutation.state,
      }));
    try {
      const text = JSON.stringify(saved);
      if (text === written) return;
      written = text;
      if (saved.length === 0) store.removeItem(STORAGE_KEY);
      else store.setItem(STORAGE_KEY, text);
    } catch (error) {
      console.error("nitro-router: could not save the paused mutations.", error);
    }
  };

  const restore = () => {
    let saved: Saved[] = [];
    try {
      const text = store.getItem(STORAGE_KEY);
      if (text) saved = JSON.parse(text) as Saved[];
    } catch (error) {
      console.error("nitro-router: could not read the paused mutations.", error);
    }
    for (const entry of saved.sort((a, b) => a.state.submittedAt - b.state.submittedAt)) {
      // Defaults for the key, such as its `mutationFn` from `setMutationDefaults`, merge in here.
      cache.build(
        client,
        {
          mutationKey: entry.mutationKey,
          scope: entry.scope ?? { id: OFFLINE_SCOPE },
          meta: entry.meta,
          ...replayOptions,
        },
        { ...entry.state, isPaused: true, status: "pending" },
      );
    }
  };

  const stopCache = cache.subscribe((event) => {
    if (event.type === "updated" && event.action?.type === "success" && event.mutation !== undefined) {
      if (isOfflineMutation(event.mutation)) reportSyncStatus({ lastSyncedAt: Date.now() });
    }
    refresh();
    persist();
  });

  const replay = () => void client.resumePausedMutations().catch(() => {});
  applyDefaults(!networkState().isConnected);
  restore();
  refresh();
  if (networkState().isConnected) replay();
  const stopNetwork = subscribeNetwork((state, previous) => {
    if (state.isConnected === previous.isConnected) return;
    applyDefaults(!state.isConnected);
    if (state.isConnected) replay();
  });

  return () => {
    stopCache();
    stopNetwork();
    applyDefaults(false);
  };
}

const connected = new WeakMap<object, { count: number; stop: () => void }>();

/**
 * Persists TanStack Query mutations made offline, which Query pauses, and replays them in order
 * with backoff once the network returns, also after the app was killed in between. A mutation
 * needs a `mutationKey` and a `mutationFn` set with `queryClient.setMutationDefaults`, since a
 * function cannot be stored. Does nothing for a client that is not TanStack Query's. Returns a
 * function that stops it.
 */
export function connectOfflineMutations(client: unknown): () => void {
  const target = client as Partial<OfflineQueryClient> | undefined;
  if (
    target === undefined ||
    typeof target.getMutationCache !== "function" ||
    typeof target.resumePausedMutations !== "function"
  ) {
    return () => {};
  }
  let entry = connected.get(target);
  if (entry === undefined) {
    entry = { count: 0, stop: connect(target as OfflineQueryClient, (storage ??= defaultStorage())) };
    connected.set(target, entry);
  }
  entry.count++;
  const shared = entry;
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    if (--shared.count > 0) return;
    shared.stop();
    connected.delete(target);
  };
}
