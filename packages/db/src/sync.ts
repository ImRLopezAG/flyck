import { networkState, subscribeNetwork } from "flyck/kit";
import { subscribeAppState } from "flyck/kit";
import { mutationStorage, syncStatusSource } from "flyck/kit";
import { randomId } from "flyck/kit";
import {
  databaseChanged,
  emitSyncSpan,
  guardDatabasePull,
  observeDatabaseChanges,
  observeDatabasePull,
} from "./syncEvents";
import { withDatabaseLock } from "./connection";

export interface SyncDatabase {
  readonly path: string;
  push(): Promise<void>;
  pull(): Promise<boolean>;
}
export interface SyncPolicy {
  db: SyncDatabase;
  /** Direct pulls with local changes either flush them first (default) or refuse the pull. */
  conflictPolicy?: "push-first" | "reject";
  pull?: { onForeground?: boolean; onReconnect?: boolean; every?: number };
  push?: { debounce: number };
  /** Overrides the default error toast, for example to supply localized text. */
  onPushError?: (error: unknown) => void;
}

const controllers = new WeakMap<object, ReturnType<typeof connect>>();

/** Base and cap of the retry delay after a failed scheduled push. */
const RETRY_BASE_MS = 1000;
const RETRY_MAX_MS = 60_000;

function validate(policy: SyncPolicy) {
  if (policy.pull?.every !== undefined && (!Number.isFinite(policy.pull.every) || policy.pull.every <= 0))
    throw new TypeError("Sync pull interval must be positive");
  if (policy.push && (!Number.isFinite(policy.push.debounce) || policy.push.debounce < 0))
    throw new TypeError("Sync push debounce must be nonnegative");
}

/** Opts one database into scheduling. Multiple windows share one scheduler and status source. */
export function createSync(
  policy: SyncPolicy,
  options: { windowId?: string; onPushError?: (error: unknown) => void; temporary?: boolean } = {},
) {
  let controller = controllers.get(policy.db);
  if (!controller) {
    controller = connect(policy, options.onPushError, options.temporary === true);
    controllers.set(policy.db, controller);
  } else if (controller.temporary && !options.temporary) {
    // A headless syncDatabase() ran before the router connected; the real policy takes over.
    controller.adopt(policy, options.onPushError);
  }
  controller.refs++;
  const own = controller;
  const stopApp =
    options.windowId === undefined
      ? () => {}
      : subscribeAppState(options.windowId, (state, previous) => {
          if (policy.pull?.onForeground && state === "active" && previous !== "active") own.schedulePull();
        });
  let disposed = false;
  return {
    /** Call after direct SQL writes; collection handlers report their writes automatically. */
    changed: () => databaseChanged(policy.db),
    sync: (options?: { signal?: AbortSignal }) => own.sync(options),
    dispose() {
      if (disposed) return;
      disposed = true;
      stopApp();
      if (--own.refs === 0) {
        own.dispose();
        controllers.delete(policy.db);
      }
    },
  };
}

function connect(policy: SyncPolicy, defaultError: ((error: unknown) => void) | undefined, temporary: boolean) {
  const { db } = policy;
  validate(policy);
  let retries = 0;
  const store = mutationStorage();
  const key = `flyck.sync:${db.path}`;
  const saved = Number(store.getItem(key) ?? 0);
  let pending = Number.isSafeInteger(saved) && saved > 0 ? saved : 0;
  const failures = new Set<"push" | "pull">();
  let disposed = false;
  const source = syncStatusSource();
  const update = () =>
    source.update({
      pending,
      failed: (failures.has("push") ? Math.max(1, pending) : 0) + (failures.has("pull") ? 1 : 0),
    });
  const persist = () => {
    if (pending === 0) store.removeItem(key);
    else store.setItem(key, String(pending));
    update();
  };
  observeDatabasePull(db);
  // Preserve the exact method references so disposal can restore them. Calls below bind db.
  // oxlint-disable-next-line typescript/unbound-method
  const originalPush = db.push;
  // oxlint-disable-next-line typescript/unbound-method
  const originalPull = db.pull;
  let queue: Promise<unknown> = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = queue.catch(() => {}).then(operation);
    queue = result;
    return result;
  };
  const run = async <T>(name: "push" | "pull", operation: () => Promise<T>): Promise<T> => {
    if (disposed) throw new Error("Sync policy was disposed");
    if (!networkState().isConnected) throw new Error("Sync requires a network connection");
    const startTime = Date.now();
    source.update(name === "push" ? { pushing: true } : { pulling: true });
    let error = false;
    try {
      const acknowledged = pending;
      const result = await operation();
      if (!disposed) {
        failures.delete(name);
        if (name === "push") {
          retries = 0;
          pending = Math.max(0, pending - acknowledged);
          persist();
        }
        update();
        source.update({ lastSyncedAt: Date.now() });
      }
      return result;
    } catch (cause) {
      error = true;
      if (!disposed) {
        // Report once per failure streak rather than toasting every retry.
        const firstFailure = !failures.has(name);
        failures.add(name);
        update();
        if (name === "push") {
          if (firstFailure)
            try {
              (policy.onPushError ?? defaultError)?.(cause);
            } catch (callbackError) {
              console.error("flyck: sync error callback failed", callbackError);
            }
          scheduleRetry();
        }
      }
      throw cause;
    } finally {
      emitSyncSpan({
        traceId: randomId(16),
        spanId: randomId(8),
        name: `sync.${name}`,
        startTime,
        endTime: Date.now(),
        attributes: {},
        status: { code: error ? "ERROR" : "OK" },
      });
      if (!disposed) source.update(name === "push" ? { pushing: false } : { pulling: false });
    }
  };
  const pushOperation = () => run("push", () => withDatabaseLock(db, () => originalPush.call(db)));
  // Collection pull wrappers already own the database lock and refresh reactive readers.
  const stopGuard = guardDatabasePull(db, () => {
    if (pending || failures.has("push")) throw new Error("Cannot pull over unacknowledged local writes");
  });
  const pullOperation = () => run("pull", () => originalPull.call(db));
  const push = () => {
    clearTimeout(timer);
    return enqueue(pushOperation);
  };
  const pull = () =>
    enqueue(async () => {
      if ((pending || failures.has("push")) && policy.conflictPolicy !== "reject") await pushOperation();
      return pullOperation();
    });
  const sync = (options: { signal?: AbortSignal } = {}) => {
    clearTimeout(timer);
    return enqueue(async () => {
      options.signal?.throwIfAborted();
      // Deliberately no pull after a failed push: pulling over unpushed local frames can conflict.
      await pushOperation();
      options.signal?.throwIfAborted();
      await pullOperation();
      options.signal?.throwIfAborted();
    });
  };
  db.push = push;
  db.pull = pull;
  const schedulePush = (reconcile = false) => {
    if (!policy.push || (!pending && !reconcile) || !networkState().isConnected) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (pending || reconcile) void push().catch(() => {});
    }, policy.push.debounce);
  };
  /** Retries a failed push with exponential backoff, until a push succeeds. */
  function scheduleRetry() {
    if (!policy.push || disposed) return;
    const delay = Math.min(RETRY_MAX_MS, Math.max(policy.push.debounce, RETRY_BASE_MS) * 2 ** retries);
    retries++;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (networkState().isConnected) void push().catch(() => {});
    }, delay);
  }
  const schedulePull = () => {
    if (networkState().isConnected) void sync().catch(() => {});
  };
  const stopChanges = observeDatabaseChanges(db, () => {
    pending++;
    persist();
    schedulePush();
  });
  const stopNetwork = subscribeNetwork((state, previous) => {
    if (state.isConnected && !previous.isConnected) {
      schedulePush(true);
      if (policy.pull?.onReconnect) schedulePull();
    }
  });
  let interval = policy.pull?.every === undefined ? undefined : setInterval(schedulePull, policy.pull.every);
  update();
  // SQL commits and the advisory counter use separate stores. Always ask the SDK to
  // push on startup/reconnect, including after a crash before the counter was saved.
  schedulePush(true);
  return {
    refs: 0,
    temporary,
    sync,
    schedulePull,
    adopt(next: SyncPolicy, nextError?: (error: unknown) => void) {
      validate(next);
      policy = next;
      defaultError = nextError;
      this.temporary = false;
      clearInterval(interval);
      interval = policy.pull?.every === undefined ? undefined : setInterval(schedulePull, policy.pull.every);
      schedulePush(true);
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      clearInterval(interval);
      stopGuard();
      stopChanges();
      stopNetwork();
      source.dispose();
      if (db.push === push) db.push = originalPush;
      if (db.pull === pull) db.pull = originalPull;
    },
  };
}

/** Suitable for defineTask and silent push handlers. Abort is checked between SDK operations. */
export async function syncDatabase(db: SyncDatabase, options: { signal?: AbortSignal } = {}) {
  options.signal?.throwIfAborted();
  // Headless task runtimes may have no router. Still acknowledge persisted pending batches
  // and publish timing and lastSyncedAt, without installing any lifecycle scheduling.
  // Every caller holds its own reference, so an overlapping call can't dispose the controller under another.
  const lease = createSync({ db }, { temporary: true });
  try {
    await lease.sync(options);
  } finally {
    lease.dispose();
  }
}
