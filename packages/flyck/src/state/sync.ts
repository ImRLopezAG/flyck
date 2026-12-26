import { useSyncExternalStore } from "react";
import { loadHybrid } from "../native/hybrid";
import type { DurableStore } from "../specs/DurableStore.nitro";
import { networkState, subscribeNetwork } from "./network";

/** How many changes wait to be sent, how many gave up, and when one last reached the server. */
export interface SyncStatus {
  pushing?: boolean;
  pulling?: boolean;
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
  if (
    next.pending === status.pending &&
    next.failed === status.failed &&
    next.lastSyncedAt === status.lastSyncedAt &&
    next.pushing === status.pushing &&
    next.pulling === status.pulling
  ) {
    return;
  }
  status = next;
  for (const listener of Array.from(listeners)) listener();
}

// Contributions from databases and paused mutations share one public status.
const sources = new Map<object, Partial<SyncStatus>>();
export function syncStatusSource() {
  const source = {};
  const aggregate = () => {
    const values = [...sources.values()];
    reportSyncStatus({
      pending: values.reduce((sum, value) => sum + (value.pending ?? 0), 0),
      failed: values.reduce((sum, value) => sum + (value.failed ?? 0), 0),
      pushing: values.some((value) => value.pushing),
      pulling: values.some((value) => value.pulling),
    });
  };
  return {
    update(change: Partial<SyncStatus>) {
      sources.set(source, { ...sources.get(source), ...change });
      aggregate();
      if (change.lastSyncedAt !== undefined) reportSyncStatus({ lastSyncedAt: change.lastSyncedAt });
    },
    dispose() {
      sources.delete(source);
      aggregate();
    },
  };
}

/** Forgets the sync status; for tests. */
export function resetSyncStatus() {
  status = INITIAL;
  listeners.clear();
  sources.clear();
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

const STORAGE_KEY = "flyck.offline-mutations";
/**
 * Mutations made offline share this scope, so Query replays them one at a time, in the order made.
 * Give it as a mutation's `scope` (for example in `setMutationDefaults`) to queue that mutation
 * even while online: a failed send is retried with backoff and kept across an app kill.
 */
export const OFFLINE_SCOPE = "flyck/offline";
/** How many times a replayed mutation retries before it counts as failed. */
const RETRIES = 5;
const retryDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, 30_000);
/**
 * An error carrying a 4xx `status` (or `response.status`), other than 408 and 429, is a refusal that
 * retrying cannot change, so the write fails at once and the next one in the queue goes ahead.
 */
function isPermanent(error: unknown): boolean {
  const value = error as { status?: unknown; response?: { status?: unknown } } | null | undefined;
  const status = typeof value?.status === "number" ? value.status : value?.response?.status;
  return typeof status === "number" && status >= 400 && status < 500 && status !== 408 && status !== 429;
}
/** Thrown instead of starting an attempt of a write the app cancelled; it is never retried. */
class CancelledWriteError extends Error {
  constructor() {
    super("flyck: the queued write was cancelled.");
    this.name = "CancelledWriteError";
  }
}
const retry = (failures: number, error: unknown) =>
  failures < RETRIES && !isPermanent(error) && !(error instanceof CancelledWriteError);

// Writes the app cancelled. The replay checks this before every attempt, since Query's retryer
// keeps running after its mutation leaves the cache.
const cancelled = new WeakSet<object>();

type MutationFn = (variables: unknown, context: unknown) => Promise<unknown>;
// Each guarded function, mapped to the app's own.
const fenced = new WeakMap<MutationFn, MutationFn>();
function fence(mutation: object, fn: MutationFn | undefined): MutationFn | undefined {
  if (fn === undefined || fenced.has(fn)) return fn;
  const guarded: MutationFn = (variables, context) =>
    cancelled.has(mutation) ? Promise.reject(new CancelledWriteError()) : fn(variables, context);
  fenced.set(guarded, fn);
  return guarded;
}
const unfenced = (fn: MutationFn | undefined) => (fn === undefined ? fn : (fenced.get(fn) ?? fn));

const newOfflineMutationId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;

let storage: MutationStorage | undefined;

/**
 * Replaces where paused mutations are kept, which is flyck's native store by default.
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

/** The durable store also used for optional database sync markers. */
export const mutationStorage = () => (storage ??= defaultStorage());

// The slice of TanStack Query's client this reads, so flyck does not import query-core.
interface MutationState {
  status: string;
  isPaused: boolean;
  variables: unknown;
  submittedAt: number;
}

interface MutationLike {
  options: {
    mutationKey?: readonly unknown[];
    scope?: { id: string };
    meta?: Record<string, unknown>;
    mutationFn?: MutationFn;
  };
  state: MutationState;
  setOptions: (options: MutationLike["options"] & Record<string, unknown>) => void;
  execute?: (variables: unknown) => Promise<unknown>;
}

interface MutationCacheLike {
  getAll(): MutationLike[];
  subscribe(
    listener: (event: { type: string; mutation?: MutationLike; action?: { type: string } }) => void,
  ): () => void;
  build: (client: unknown, options: Record<string, unknown>, state?: MutationState) => MutationLike;
}

export interface OfflineQueryClient {
  getMutationCache(): MutationCacheLike;
  resumePausedMutations(): Promise<unknown>;
}

interface Saved {
  mutationKey: readonly unknown[];
  scope?: { id: string };
  meta?: Record<string, unknown>;
  state: MutationState;
}

// Storage can contain a mixture of intact and damaged rows after an upgrade.
// Never turn an unknown or completed status into a new write.
function isSaved(value: unknown): value is Saved {
  const row = value as Partial<Saved> | null;
  return (
    Array.isArray(row?.mutationKey) &&
    (row.scope === undefined || row.scope?.id === OFFLINE_SCOPE) &&
    (row.state?.status === "pending" || row.state?.status === "error") &&
    Number.isFinite(row.state.submittedAt)
  );
}

// A storage adapter has one durable snapshot. Each connected Query client owns only
// its own writes, so it cannot replay or erase those of another live client.
interface SharedQueue {
  clients: Set<Map<string, Saved>>;
  detached: Saved[];
  written?: string;
}
const queues = new WeakMap<MutationStorage, SharedQueue>();
const clientQueues = new WeakMap<object, SharedQueue>();

/** Look up an unacknowledged write across clients sharing this storage, including retained failures. */
export function findOfflineMutation(client: object, id: string) {
  const queue = clientQueues.get(client);
  if (!queue) return;
  for (const writes of queue.clients) {
    const entry = writes.get(id);
    if (entry) return entry;
  }
  return queue.detached.find((entry) => entry.meta?.offlineMutationId === id);
}

// Each Query update replaces its saved entry. Unchanged entries can reuse their JSON even
// when another client writes the shared snapshot. Removed entries need no explicit eviction.
const encodedWrites = new WeakMap<Saved, string>();

const isOfflineMutation = (mutation: MutationLike) => mutation.options.scope?.id === OFFLINE_SCOPE;

function outstandingId(mutation: MutationLike) {
  const id = mutation.options.meta?.offlineMutationId;
  if (!isOfflineMutation(mutation) || mutation.options.mutationKey === undefined || typeof id !== "string") return;
  if (mutation.state.status === "pending" || mutation.state.status === "error") return id;
}

function connect(client: OfflineQueryClient, store: MutationStorage): () => void {
  const cache = client.getMutationCache();
  const source = syncStatusSource();
  const replayOptions = { retry, retryDelay };

  // Intercept construction before Query registers a mutation in its scope queue. Existing
  // observers already hold defaulted options, so changing client defaults cannot do this.
  const originalBuild = cache.build;
  const build: MutationCacheLike["build"] = (target, options, state) => {
    const mutation = originalBuild.call(
      cache,
      target,
      !networkState().isConnected || (options.scope as { id?: string } | undefined)?.id === OFFLINE_SCOPE
        ? { ...options, scope: { id: OFFLINE_SCOPE }, ...replayOptions }
        : options,
      state,
    );
    if (isOfflineMutation(mutation)) {
      mutation.options.mutationFn = fence(mutation, mutation.options.mutationFn);
      // Query captures meta before its first pending event. Reject a second owner
      // before that event can overwrite the original row or acknowledge it early.
      const execute = mutation.execute?.bind(mutation);
      if (execute && mutation.options.mutationKey !== undefined) {
        mutation.execute = (variables) => {
          const id = mutation.options.meta?.offlineMutationId;
          if (mutation.state.status === "idle" && typeof id === "string" && findOfflineMutation(client, id)) {
            return Promise.reject(new Error("flyck: offlineMutationId already belongs to an outstanding write"));
          }
          return execute(variables);
        };
      }
      const setOptions = mutation.setOptions.bind(mutation);
      // Observers refresh options on render. Keep this mutation in the queue it was registered
      // in, with the same identity, even if the observer's next options were defaulted online.
      mutation.setOptions = (next) =>
        setOptions({
          ...next,
          scope: { id: OFFLINE_SCOPE },
          ...replayOptions,
          meta: { ...next.meta, offlineMutationId: mutation.options.meta?.offlineMutationId },
          mutationFn: fence(mutation, next.mutationFn as MutationFn | undefined),
        });
    }
    return mutation;
  };
  cache.build = build;

  const refresh = () => {
    // Keyed mutations remain visible even after Query garbage-collects a terminal failure.
    let pending = 0;
    let failed = 0;
    for (const { state } of outstanding.values()) {
      if (state.status === "pending") pending++;
      else if (state.status === "error") failed++;
    }
    for (const mutation of cache.getAll()) {
      const keyed = mutation.options.mutationKey !== undefined;
      if (isOfflineMutation(mutation)) {
        if (keyed) continue; // Already counted through outstanding.
        if (mutation.state.status === "pending") pending++;
        else if (mutation.state.status === "error") failed++;
      } else if (keyed && mutation.state.status === "error") {
        // A keyed online change refused by the server never entered the queue.
        failed++;
      }
    }
    source.update({ pending, failed });
  };

  let queue = queues.get(store);
  if (!queue) {
    queue = { clients: new Set(), detached: [] };
    queues.set(store, queue);
  }
  // Keep failures even after Query garbage-collects its cache entry.
  const outstanding = new Map<string, Saved>();
  const track = (mutation: MutationLike) => {
    const { mutationKey, scope, meta } = mutation.options;
    if (!isOfflineMutation(mutation) || mutationKey === undefined) return;
    const id =
      typeof meta?.offlineMutationId === "string" && meta.offlineMutationId.trim()
        ? meta.offlineMutationId
        : newOfflineMutationId();
    if (meta?.offlineMutationId !== id) mutation.options.meta = { ...meta, offlineMutationId: id };
    const state = mutation.state;
    if (state.status === "success") outstanding.delete(id);
    else if (state.status === "pending" || state.status === "error") {
      outstanding.set(id, { mutationKey, scope, meta: mutation.options.meta, state });
    }
  };
  const persist = () => {
    const saved = queue.detached.slice();
    for (const writes of queue.clients) {
      for (const entry of writes.values()) saved.push(entry);
    }
    saved.sort((a, b) => a.state.submittedAt - b.state.submittedAt);
    // Each write on its own, so one with variables that can't be saved doesn't lose the rest.
    const parts: string[] = [];
    for (const entry of saved) {
      try {
        let encoded = encodedWrites.get(entry);
        if (encoded === undefined) {
          encoded = JSON.stringify(entry);
          encodedWrites.set(entry, encoded);
        }
        parts.push(encoded);
      } catch (error) {
        console.error("flyck: could not save a paused mutation.", error);
      }
    }
    try {
      const text = `[${parts.join(",")}]`;
      if (text === queue.written) return;
      if (parts.length === 0) store.removeItem(STORAGE_KEY);
      else store.setItem(STORAGE_KEY, text);
      queue.written = text;
    } catch (error) {
      console.error("flyck: could not save the paused mutations.", error);
    }
  };

  const restore = () => {
    const saved = queue.detached;
    queue.detached = [];
    if (queue.clients.size === 0) {
      try {
        const text = store.getItem(STORAGE_KEY);
        if (text) {
          queue.written = text;
          const rows: unknown = JSON.parse(text);
          return Array.isArray(rows) ? rows.filter(isSaved) : [];
        }
      } catch (error) {
        console.error("flyck: could not read the paused mutations.", error);
      }
    }
    return saved;
  };

  const saved = restore();
  queue.clients.add(outstanding);
  clientQueues.set(client, queue);
  // Build before subscribing. Query emits an added event for every row, which
  // would otherwise serialize the entire queue once per row on the startup path.
  // A router can reconnect to the same Query client. Its existing mutations still
  // own their retryers, and may even have finished while no router was attached.
  const known = new Set<string>();
  for (const mutation of cache.getAll()) {
    if (!isOfflineMutation(mutation) || mutation.state.status === "idle") continue;
    track(mutation);
    const id = mutation.options.meta?.offlineMutationId;
    if (typeof id === "string") known.add(id);
  }
  if (saved.length > 0 || outstanding.size > 0) {
    for (const entry of saved.sort((a, b) => a.state.submittedAt - b.state.submittedAt)) {
      const id = entry.meta?.offlineMutationId;
      if (typeof id === "string") {
        if (known.has(id)) continue;
        known.add(id);
      }
      // Defaults for the key, such as its `mutationFn` from `setMutationDefaults`, merge in here.
      const restored = cache.build(
        client,
        {
          mutationKey: entry.mutationKey,
          scope: entry.scope ?? { id: OFFLINE_SCOPE },
          meta: entry.meta,
          ...replayOptions,
        },
        {
          ...entry.state,
          isPaused: entry.state.status !== "error",
          status: entry.state.status === "error" ? "error" : "pending",
        },
      );
      track(restored);
    }
    persist();
  }

  // Query's retryer may still emit updates after a removal. Only a late success
  // can affect the durable queue then. A late error must never resurrect a cancellation.
  const removed = new WeakSet<MutationLike>();
  // Removed from the cache while its retryer still runs: still cancellable by offlineMutationId.
  const detached = new Map<string, MutationLike>();
  const stopCache = cache.subscribe((event) => {
    if (event.type !== "added" && event.type !== "removed" && event.type !== "updated") return;
    const mutation = event.mutation;
    if (mutation === undefined) return;
    // A stored write is forgotten only once delivered or cancelled. Leaving the cache, by
    // `remove`, `clear` or garbage collection, does not count: it is sent after a relaunch.
    const id = mutation.options.meta?.offlineMutationId;
    const durable = isOfflineMutation(mutation) && mutation.options.mutationKey !== undefined;
    if (event.type === "removed") {
      removed.add(mutation);
      if (cancelled.has(mutation)) {
        const owner = outstandingId(mutation);
        if (owner !== undefined) outstanding.delete(owner);
      } else if (durable && typeof id === "string" && mutation.state.status === "pending") {
        detached.set(id, mutation);
      }
    } else if (event.type === "updated" && event.action?.type === "success") {
      if (typeof id === "string" && detached.get(id) === mutation) detached.delete(id);
      if (durable && !cancelled.has(mutation) && typeof id === "string") outstanding.delete(id);
      if (isOfflineMutation(mutation)) source.update({ lastSyncedAt: Date.now() });
    } else {
      if (removed.has(mutation) || cancelled.has(mutation)) {
        if (typeof id === "string" && detached.get(id) === mutation && mutation.state.status !== "pending")
          detached.delete(id);
        return;
      }
      if (durable) track(mutation);
    }
    if (holding) return;
    // Query builds an idle mutation before execute starts. It needs its id immediately,
    // but the snapshot and counts stay unchanged until the first pending event.
    if (event.type === "added" && mutation.state.status === "idle") return;
    if (durable) persist();
    refresh();
  });

  // While a replacement swaps the old write for the new one, events do not save a half-done queue.
  let holding = false;
  const replace = (old: MutationLike, variables: unknown): MutationLike | undefined => {
    // Query runs a scope's writes in the order they joined it and cannot move one. A replacement
    // joins the back, so only the last unfinished write can be replaced without overtaking.
    const all = cache.getAll();
    const scope = old.options.scope?.id;
    const later = all.slice(all.indexOf(old) + 1);
    if (later.some((mutation) => mutation.options.scope?.id === scope && mutation.state.status === "pending")) {
      return undefined;
    }
    let next: MutationLike;
    let sent: Promise<unknown> | undefined;
    holding = true;
    try {
      cancelled.add(old);
      (cache as MutationCacheLike & { remove(mutation: unknown): void }).remove(old);
      const { offlineMutationId: _, ...meta } = old.options.meta ?? {};
      const id = newOfflineMutationId();
      next = cache.build(client, {
        ...old.options,
        scope: { id: OFFLINE_SCOPE },
        meta: { ...meta, offlineMutationId: id },
        mutationFn: unfenced(old.options.mutationFn),
      });
      sent = next.execute?.(variables);
      if (!next.execute && old.options.mutationKey !== undefined) {
        outstanding.set(id, {
          mutationKey: old.options.mutationKey,
          scope: { id: OFFLINE_SCOPE },
          meta: next.options.meta,
          state: { ...next.state, status: "pending", isPaused: true, variables, submittedAt: Date.now() },
        });
      }
    } finally {
      holding = false;
    }
    // One write holds the new entry and not the old, so a crash keeps exactly one of them.
    persist();
    refresh();
    sent?.catch(() => {});
    return next;
  };

  const replay = () => void client.resumePausedMutations().catch(() => {});
  refresh();
  if (networkState().isConnected) replay();
  const stopNetwork = subscribeNetwork((state, previous) => {
    if (state.isConnected === previous.isConnected) return;
    if (state.isConnected) replay();
  });

  // Cancels a group of writes with one save, so a crash keeps all of them or none.
  const cancelAll = (mutations: readonly (object | string)[]) => {
    holding = true;
    try {
      let byId: Map<string, MutationLike> | undefined;
      for (const each of mutations) {
        if (typeof each === "string" && !byId) {
          byId = new Map();
          for (const candidate of cache.getAll()) {
            const id = outstandingId(candidate);
            if (id !== undefined) byId.set(id, candidate);
          }
        }
        const mutation = typeof each === "string" ? (byId?.get(each) ?? detached.get(each)) : each;
        // Gone from the cache: forget its stored entry and stop any retryer still running.
        if (typeof each === "string") {
          outstanding.delete(each);
          detached.delete(each);
        }
        if (mutation === undefined) continue;
        cancelled.add(mutation);
        (cache as MutationCacheLike & { remove(mutation: unknown): void }).remove(mutation);
      }
    } finally {
      holding = false;
    }
    persist();
    refresh();
  };

  replacements.set(client, replace);
  cancellations.set(client, cancelAll);
  return () => {
    replacements.delete(client);
    cancellations.delete(client);
    stopCache();
    stopNetwork();
    clientQueues.delete(client);
    queue.clients.delete(outstanding);
    if (queue.clients.size === 0) queues.delete(store);
    else for (const entry of outstanding.values()) queue.detached.push(entry);
    source.dispose();
    if (cache.build === build) cache.build = originalBuild;
  };
}

/**
 * Takes a queued write out of the offline queue for good, also from storage, whether it is waiting,
 * backing off between retries, or has failed: no attempt of it starts after this returns, now or
 * after a restart. An attempt already sent cannot be recalled, so the server may still receive
 * that one; send `offlineMutationId` as an idempotency key if that matters. Only this and
 * delivery forget a stored write: removing a mutation from the cache, or clearing the cache,
 * leaves it stored and it is sent after a relaunch. To replace a waiting write, use
 * `replaceOfflineMutation`.
 *
 * Pass an array to cancel writes that belong together, such as a create and the edits queued
 * behind it: storage is saved once, so an app kill midway keeps all of them or none.
 *
 * A write can also be named by its `offlineMutationId` (from the mutation's `meta`), which still
 * works once Query has garbage-collected a failed write's mutation object.
 */
export function cancelOfflineMutation(client: unknown, mutation: unknown): void {
  warnUnconnected(client);
  const target = client as Partial<OfflineQueryClient> | undefined;
  if (typeof target?.getMutationCache !== "function") return;
  const mutations = (Array.isArray(mutation) ? mutation : [mutation]) as (object | string)[];
  const cancelAll = cancellations.get(target);
  if (cancelAll !== undefined) return cancelAll(mutations);
  const cache = target.getMutationCache() as MutationCacheLike & { remove(mutation: unknown): void };
  for (const each of mutations) {
    if (typeof each === "string") continue;
    cancelled.add(each);
    cache.remove(each);
  }
}

const replacements = new WeakMap<object, (old: MutationLike, variables: unknown) => MutationLike | undefined>();
const cancellations = new WeakMap<object, (mutations: readonly (object | string)[]) => void>();

const warned = new WeakSet<object>();
function warnUnconnected(client: unknown) {
  if (process.env.NODE_ENV === "production" || typeof client !== "object" || client === null) return;
  if (replacements.has(client) || warned.has(client)) return;
  warned.add(client);
  console.warn(
    "flyck: the offline queue was changed on a client that connectOfflineMutations has not connected; " +
      "storage is not updated for it.",
  );
}

/**
 * Swaps a queued write that has not reached the server, waiting or failed, for the same write with
 * new `variables`, and returns the new mutation. Storage holds the old entry or the new one at
 * every moment, never neither, so an app kill midway loses nothing; no attempt of the old write
 * starts afterwards, as with `cancelOfflineMutation`. The new write gets a new `offlineMutationId`
 * and joins the back of the queue. Use it to fold an edit into a create the server never stored.
 *
 * Only the last unfinished write of its queue is replaced. When another write waits or runs after
 * it, nothing changes and this returns undefined: send the edit as an ordinary write instead, which
 * the queue delivers after the one it edits. Also does nothing and returns undefined on a client
 * that `connectOfflineMutations` has not connected.
 */
export function replaceOfflineMutation<TMutation>(
  client: unknown,
  mutation: TMutation,
  variables: unknown,
): TMutation | undefined {
  warnUnconnected(client);
  const replace = replacements.get(client as object);
  return replace === undefined ? undefined : (replace(mutation as MutationLike, variables) as TMutation);
}

const connected = new WeakMap<object, { count: number; stop: () => void }>();

/**
 * Persists TanStack Query mutations made offline, which Query pauses, and replays them in order
 * with backoff once the network returns, also after the app was killed in between. A mutation
 * needs a `mutationKey` and a `mutationFn` set with `queryClient.setMutationDefaults`, since a
 * function cannot be stored. The mutation function receives `context.meta.offlineMutationId`,
 * stable across retries and restarts; send it as an idempotency key to a server that deduplicates
 * writes. Two outstanding keyed mutations cannot share an id. Delivery can repeat if the app
 * dies after the server commits but before acknowledgment.
 * Terminal failures stay stored and are not automatically retried after restart; a 4xx refusal
 * fails without retries. `cancelOfflineMutation` takes a write out of the queue and storage. Does nothing
 * for a client that is not TanStack Query's. Returns a function that stops it.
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
    entry = {
      count: 0,
      stop: connect(target as OfflineQueryClient, (storage ??= defaultStorage())),
    };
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
