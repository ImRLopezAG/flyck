import "../test-register";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { createSync, syncDatabase } from "./sync";
import { databaseChanged, observeSyncSpans } from "./syncEvents";
import { reportNetwork, resetNetwork } from "../../flyck/src/state/network";
import { reportAppState, resetAppStates } from "../../flyck/src/state/appState";
import { resetSyncStatus } from "../../flyck/src/state/sync";
import { setMutationStorage, useSyncStatus } from "flyck/state";
import { createRouter } from "flyck";
import { createRootRoute, createRoute } from "flyck";
import { setToastPresenter, toastQueue } from "flyck/kit";
import { sdkFixture } from "../test/fixtures/turso";

const cleanups: (() => void)[] = [];
const online = (isConnected: boolean) => reportNetwork({ isConnected, type: "wifi", isExpensive: false });
const status = () => {
  let value!: ReturnType<typeof useSyncStatus>;
  const Read = () => {
    value = useSyncStatus();
    return null;
  };
  renderToString(createElement(Read));
  return value;
};
afterEach(() => {
  cleanups.splice(0).forEach((stop) => stop());
  resetNetwork();
  resetAppStates();
  resetSyncStatus();
  setMutationStorage(undefined);
  vi.useRealTimers();
});
const database = () => ({ path: "mock.db", push: vi.fn(async () => {}), pull: vi.fn(async () => true) });

it.each([true, false])(
  "recovers a committed write without a pending counter after restart (online: %s)",
  async (connected) => {
    vi.useFakeTimers();
    const data = new Map<string, string>();
    setMutationStorage({
      getItem: (key) => data.get(key),
      setItem: (key, value) => void data.set(key, value),
      removeItem: (key) => void data.delete(key),
    });
    const native = sdkFixture();
    Object.defineProperty(native, "path", { value: "crash.db" });
    const sent: unknown[] = [];
    native.push = async () => {
      sent.push(...(await native.query("SELECT * FROM notes")));
    };
    online(false);
    const first = createSync({ db: native, push: { debounce: 500 } });
    await native.exec("BEGIN; INSERT INTO notes VALUES (1, 'survives crash'); COMMIT;");
    // Stop at the crash boundary: SQL committed, but no change notification was persisted.
    expect(data.size).toBe(0);
    first.dispose();
    online(connected);
    const restarted = createSync({ db: native, push: { debounce: 500 } });
    cleanups.push(() => restarted.dispose());
    expect(status().pending).toBe(0);
    await vi.advanceTimersByTimeAsync(500);
    if (!connected) {
      expect(sent).toEqual([]);
      online(true);
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(sent).toEqual([{ id: 1, title: "survives crash" }]);
  },
);

it("stays local without a policy, then debounces three local edits into one push", async () => {
  vi.useFakeTimers();
  const db = database();
  databaseChanged(db);
  await vi.advanceTimersByTimeAsync(1000);
  expect(db.push).not.toHaveBeenCalled();
  const sdkPush = db.push;
  const sync = createSync({ db, push: { debounce: 500 } });
  cleanups.push(() => sync.dispose());
  databaseChanged(db);
  databaseChanged(db);
  databaseChanged(db);
  expect(status().pending).toBe(3);
  await vi.advanceTimersByTimeAsync(499);
  expect(sdkPush).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(sdkPush).toHaveBeenCalledTimes(1);
  expect(status().pending).toBe(0);
  expect(status().lastSyncedAt).toEqual(expect.any(Number));
});

it("pulls on foreground, reconnect and interval; disposal stops scheduling", async () => {
  vi.useFakeTimers();
  const db = database();
  const pull = db.pull;
  const sync = createSync({ db, pull: { onForeground: true, onReconnect: true, every: 1000 } }, { windowId: "main" });
  reportAppState("main", "background");
  reportAppState("main", "active");
  await vi.advanceTimersByTimeAsync(0);
  expect(pull).toHaveBeenCalledTimes(1);
  online(false);
  await vi.advanceTimersByTimeAsync(1000);
  expect(pull).toHaveBeenCalledTimes(1);
  online(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(pull).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1000);
  expect(pull).toHaveBeenCalledTimes(3);
  sync.dispose();
  await vi.advanceTimersByTimeAsync(1000);
  expect(pull).toHaveBeenCalledTimes(3);
});

it.each(["reconnect", "foreground", "interval"])(
  "flushes pending edits before a scheduled %s pull",
  async (trigger) => {
    vi.useFakeTimers();
    online(false);
    const db = database();
    const order: string[] = [];
    db.push.mockImplementation(async () => {
      order.push("push");
    });
    db.pull.mockImplementation(async () => {
      order.push("pull");
      return true;
    });
    const sync = createSync(
      {
        db,
        push: { debounce: 500 },
        pull: {
          onReconnect: trigger === "reconnect",
          onForeground: trigger === "foreground",
          every: trigger === "interval" ? 100 : undefined,
        },
      },
      { windowId: "main" },
    );
    cleanups.push(() => sync.dispose());
    databaseChanged(db);
    online(true);
    if (trigger === "foreground") {
      reportAppState("main", "background");
      reportAppState("main", "active");
    }
    await vi.advanceTimersByTimeAsync(trigger === "interval" ? 100 : 0);
    expect(order).toEqual(["push", "pull"]);
    expect(status().pending).toBe(0);
    // The flushed debounce must not send a duplicate push later.
    if (trigger !== "interval") {
      await vi.advanceTimersByTimeAsync(500);
      expect(order).toEqual(["push", "pull"]);
    }
  },
);

it("does not run a scheduled pull after its push fails", async () => {
  vi.useFakeTimers();
  online(false);
  const db = database();
  const push = db.push;
  const pull = db.pull;
  push.mockRejectedValue(new Error("offline conflict"));
  const sync = createSync({ db, push: { debounce: 500 }, pull: { onReconnect: true } });
  cleanups.push(() => sync.dispose());
  databaseChanged(db);
  online(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(push).toHaveBeenCalledOnce();
  expect(pull).not.toHaveBeenCalled();
  expect(status()).toMatchObject({ pending: 1, failed: 1 });
});

it("keeps offline edits durable, then a background call pushes before pulling", async () => {
  const data = new Map<string, string>();
  setMutationStorage({
    getItem: (key) => data.get(key),
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  });
  const db = database();
  online(false);
  const order: string[] = [];
  db.push.mockImplementation(async () => {
    order.push("push");
  });
  db.pull.mockImplementation(async () => {
    order.push("pull");
    return true;
  });
  const first = createSync({ db });
  databaseChanged(db);
  first.dispose();
  const second = createSync({ db });
  cleanups.push(() => second.dispose());
  expect(status().pending).toBe(1);
  online(true);
  await syncDatabase(db);
  expect(order).toEqual(["push", "pull"]);
  expect(status().pending).toBe(0);
  expect(status().lastSyncedAt).toEqual(expect.any(Number));
  expect(data.size).toBe(0);
});

it("keeps edits made during a push pending until the next acknowledgment", async () => {
  const db = database();
  let finish!: () => void;
  let started!: () => void;
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  db.push.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
        started();
      }),
  );
  const sync = createSync({ db });
  cleanups.push(() => sync.dispose());
  databaseChanged(db);
  const sending = db.push();
  await ready;
  expect(status().pushing).toBe(true);
  databaseChanged(db);
  finish();
  await sending;
  expect(status()).toMatchObject({ pending: 1, pushing: false });
  await db.push();
  expect(status().pending).toBe(0);
});

it("acknowledges durable batches in a headless task without a connected root policy", async () => {
  const data = new Map<string, string>();
  setMutationStorage({
    getItem: (key) => data.get(key),
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  });
  const db = database();
  const sync = createSync({ db });
  sync.changed();
  sync.dispose();
  await syncDatabase(db);
  expect(data.size).toBe(0);
  expect(status().lastSyncedAt).toEqual(expect.any(Number));
});

it("does not pull after a rejected push or an aborted background task", async () => {
  const db = database();
  const pull = db.pull;
  db.push.mockRejectedValueOnce(new Error("mock conflict"));
  const sync = createSync({ db });
  cleanups.push(() => sync.dispose());
  await expect(syncDatabase(db)).rejects.toThrow("mock conflict");
  expect(pull).not.toHaveBeenCalled();
  const abort = new AbortController();
  const next = database();
  const nextPull = next.pull;
  next.push.mockImplementation(async () => {
    abort.abort();
  });
  await expect(syncDatabase(next, { signal: abort.signal })).rejects.toThrow();
  expect(nextPull).not.toHaveBeenCalled();
});

it("connects the root policy and resolves a failed push toast through root defaults", async () => {
  setToastPresenter({});
  const db = database();
  db.push.mockRejectedValue(new Error("mock failure"));
  const root = createRootRoute({ sync: { db }, toast: { position: "top", duration: "infinite" } });
  const index = createRoute({ getParentRoute: () => root, path: "/" });
  const router = createRouter({ routeTree: root.addChildren([index]), initialHref: "/" });
  cleanups.push(() => {
    router.disconnect();
    for (const entry of toastQueue.visible()) toastQueue.dismiss(entry.id);
  });
  await router.load();
  await expect(db.push()).rejects.toThrow("mock failure");
  expect(toastQueue.visible().map((entry) => entry.toast)).toContainEqual(
    expect.objectContaining({ title: "Could not sync changes", position: "top", haptic: "error" }),
  );
});

it("retains failed pushes and emits an error span and configured error callback", async () => {
  const db = database();
  db.push.mockRejectedValue(new Error("conflict"));
  const spans: unknown[] = [];
  cleanups.push(observeSyncSpans((span) => spans.push(span)));
  const onPushError = vi.fn();
  const sync = createSync({ db, onPushError });
  cleanups.push(() => sync.dispose());
  databaseChanged(db);
  await expect(db.push()).rejects.toThrow("conflict");
  expect(status()).toMatchObject({ pending: 1, failed: 1 });
  expect(onPushError).toHaveBeenCalledOnce();
  expect(spans).toEqual([expect.objectContaining({ name: "sync.push", status: { code: "ERROR" } })]);
});

it("lets the root's policy replace the temporary one of an in-flight headless sync", async () => {
  vi.useFakeTimers();
  online(true);
  const db = database();
  const push = db.push;
  let release!: () => void;
  push.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)));
  const headless = syncDatabase(db);
  await vi.advanceTimersByTimeAsync(0);
  const sync = createSync({ db, push: { debounce: 500 } });
  cleanups.push(() => sync.dispose());
  release();
  await headless;
  await vi.advanceTimersByTimeAsync(500);
  push.mockClear();
  databaseChanged(db);
  await vi.advanceTimersByTimeAsync(500);
  expect(push).toHaveBeenCalledOnce();
});

it("keeps overlapping headless syncs on one controller alive until both finish", async () => {
  online(true);
  const db = database();
  const pull = db.pull;
  let release!: () => void;
  db.push.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)));
  const first = syncDatabase(db);
  const second = syncDatabase(db);
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  release();
  await expect(Promise.all([first, second])).resolves.toEqual([undefined, undefined]);
  expect(pull).toHaveBeenCalledTimes(2);
});

it("retries a failed push with backoff and reports the failure once per streak", async () => {
  vi.useFakeTimers();
  online(true);
  const db = database();
  const push = db.push;
  push.mockRejectedValueOnce(new Error("down")).mockRejectedValueOnce(new Error("down"));
  const onPushError = vi.fn();
  const sync = createSync({ db, push: { debounce: 0 }, onPushError });
  cleanups.push(() => sync.dispose());
  await vi.advanceTimersByTimeAsync(0);
  expect(push).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1000);
  expect(push).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1999);
  expect(push).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(push).toHaveBeenCalledTimes(3);
  expect(onPushError).toHaveBeenCalledOnce();
  expect(status()).toMatchObject({ failed: 0 });
  await vi.advanceTimersByTimeAsync(120_000);
  expect(push).toHaveBeenCalledTimes(3);
});

it.each(["reject", "push-first"] as const)("protects durable writes on direct pull with %s", async (conflictPolicy) => {
  online(true);
  const db = database();
  const { push, pull } = db;
  push.mockRejectedValueOnce(new Error("conflict"));
  const first = createSync({ db, conflictPolicy });
  first.changed();
  await expect(db.pull()).rejects.toThrow(conflictPolicy === "reject" ? "unacknowledged" : "conflict");
  expect(pull).not.toHaveBeenCalled();
  expect(push).toHaveBeenCalledTimes(conflictPolicy === "reject" ? 0 : 1);
  first.dispose();
  push.mockReset().mockResolvedValue(undefined);
  const restored = createSync({ db });
  cleanups.push(() => restored.dispose());
  expect(status().pending).toBe(1);
  await db.pull();
  expect(push).toHaveBeenCalledOnce();
  expect(pull).toHaveBeenCalledOnce();
  expect(status().pending).toBe(0);
});
