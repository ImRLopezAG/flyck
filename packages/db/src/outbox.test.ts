import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { QueryClient, onlineManager } from "@tanstack/query-core";
import { createCollection, localOnlyCollectionOptions } from "@tanstack/db";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { createOutbox } from "./outbox";
import { reportNetwork, resetNetwork } from "../../flyck/src/state/network";
import { resetSyncStatus } from "../../flyck/src/state/sync";
import { setMutationStorage, useSyncStatus } from "flyck/state";
import { createSync } from "./sync";
import { observeSyncSpans } from "./syncEvents";

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const network = (isConnected: boolean) => {
  onlineManager.setOnline(isConnected);
  reportNetwork({ isConnected, type: "wifi", isExpensive: false });
};
afterEach(() => {
  resetNetwork();
  resetSyncStatus();
  setMutationStorage(undefined);
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

it("persists collection handler enqueues in the existing queue and restores in order with stable IDs", async () => {
  const data = new Map<string, string>();
  setMutationStorage({
    getItem: (key) => data.get(key),
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  });
  network(false);
  const handler = vi.fn(async (_value: { title: string }, _context: { meta?: Record<string, unknown> }) => {});
  const first = createOutbox({ queryClient: new QueryClient(), handlers: { insert: handler } });
  await first.enqueue("insert", { title: "one" });
  await first.enqueue("insert", { title: "two" });
  expect(handler).not.toHaveBeenCalled();
  expect(data.size).toBe(1);
  const saved = JSON.parse([...data.values()][0]!);
  expect(saved).toHaveLength(2);
  first.dispose();
  const second = createOutbox({ queryClient: new QueryClient(), handlers: { insert: handler } });
  network(true);
  await tick();
  await tick();
  expect(handler.mock.calls.map(([value]) => value.title)).toEqual(["one", "two"]);
  expect(handler.mock.calls.map(([, context]) => context.meta?.offlineMutationId)).toEqual(
    saved.map((entry: any) => entry.meta.offlineMutationId),
  );
  expect(data.size).toBe(0);
  second.dispose();
});

it("backs off a failed replay through the existing retry policy", async () => {
  vi.useFakeTimers();
  network(false);
  const spans: unknown[] = [];
  const stopSpans = observeSyncSpans((span) => spans.push(span));
  const handler = vi.fn(async (_value: { id: number }) => {
    throw new Error("unavailable");
  });
  const outbox = createOutbox({ queryClient: new QueryClient(), handlers: { insert: handler } });
  await outbox.enqueue("insert", { id: 1 });
  network(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(handler).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(999);
  expect(handler).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(handler).toHaveBeenCalledTimes(6);
  const Read = () => String(useSyncStatus().failed);
  expect(renderToString(createElement(Read))).toBe("1");
  expect(spans).toHaveLength(6);
  expect(spans[0]).toMatchObject({ name: "sync.outbox", attributes: {}, status: { code: "ERROR" } });
  stopSpans();
  outbox.dispose();
});

it("settles a collection insert offline and combines cloud and API status without overwriting", async () => {
  network(false);
  const handler = vi.fn(async (_value: { id: number; title: string }) => {});
  const outbox = createOutbox({ queryClient: new QueryClient(), handlers: { insert: handler } });
  const sync = createSync({ db: { path: "combined", push: async () => {}, pull: async () => false } });
  const collection = createCollection(
    localOnlyCollectionOptions({
      getKey: (row: { id: number; title: string }) => row.id,
      onInsert: async ({ transaction }) => {
        for (const mutation of transaction.mutations) await outbox.enqueue("insert", mutation.modified);
      },
    }),
  );
  try {
    await collection.preload();
    await collection.insert({ id: 1, title: "offline" }).when("settled");
    expect(collection.get(1)?.title).toBe("offline");
    expect(handler).not.toHaveBeenCalled();
    sync.changed();
    const Read = () => String(useSyncStatus().pending);
    expect(renderToString(createElement(Read))).toBe("2");
    network(true);
    await tick();
    await sync.sync();
    expect(renderToString(createElement(Read))).toBe("0");
    expect(handler).toHaveBeenCalledOnce();
  } finally {
    outbox.dispose();
    sync.dispose();
    await collection.cleanup();
  }
});

it("reports a mutation's final failure through onError", async () => {
  network(true);
  const onError = vi.fn();
  const outbox = createOutbox({
    queryClient: new QueryClient(),
    // A 4xx refusal is permanent, so the queue fails it without retrying.
    handlers: {
      insert: async (_value: { title: string }) =>
        Promise.reject(Object.assign(new Error("rejected by server"), { status: 422 })),
    },
    onError,
  });
  await outbox.enqueue("insert", { title: "x" });
  await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());
  expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "rejected by server" }), {
    name: "insert",
    value: { title: "x" },
  });
  outbox.dispose();
});

it("reports a terminal replay failure exactly once after restart", async () => {
  const data = new Map<string, string>();
  setMutationStorage({
    getItem: (key) => data.get(key),
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  });
  network(false);
  const error = Object.assign(new Error("rejected"), { status: 422 });
  const handlers = { insert: async (_value: { title: string }) => Promise.reject(error) };
  const first = createOutbox({ queryClient: new QueryClient(), handlers });
  await first.enqueue("insert", { title: "saved" });
  first.dispose();
  const onError = vi.fn();
  const second = createOutbox({ queryClient: new QueryClient(), handlers, onError });
  network(true);
  await tick();
  expect(onError).toHaveBeenCalledExactlyOnceWith(error, { name: "insert", value: { title: "saved" } });
  second.dispose();
  const third = createOutbox({ queryClient: new QueryClient(), handlers, onError });
  await tick();
  expect(onError).toHaveBeenCalledOnce();
  third.dispose();
});

it.each(["retain", "server-wins", "failed resolver", "resolved"] as const)(
  "applies %s to a replayed conflict",
  async (policy) => {
    const data = new Map<string, string>();
    setMutationStorage({
      getItem: (key) => data.get(key),
      setItem: (key, value) => void data.set(key, value),
      removeItem: (key) => void data.delete(key),
    });
    network(false);
    const handlers = { save: async (_value: number) => Promise.reject({ response: { status: 409 } }) };
    const first = createOutbox({ queryClient: new QueryClient(), handlers });
    await first.enqueue("save", 42);
    const [saved] = JSON.parse([...data.values()][0]!);
    first.dispose();
    const onError = vi.fn();
    const second = createOutbox({
      queryClient: new QueryClient(),
      handlers,
      onError,
      conflictPolicy:
        policy === "failed resolver"
          ? async () => {
              throw { status: 422 };
            }
          : policy === "resolved"
            ? async () => "resolved" as const
            : policy,
    });
    network(true);
    await tick();
    if (policy === "server-wins" || policy === "resolved") {
      expect(data.size).toBe(0);
      expect(onError).not.toHaveBeenCalled();
    } else {
      expect(onError).toHaveBeenCalledOnce();
      expect(JSON.parse([...data.values()][0]!)).toMatchObject([
        { meta: saved.meta, state: { status: "error", variables: 42 } },
      ]);
    }
    second.dispose();
  },
);

it("replays a committed write through two lost acknowledgements using the original key", async ({ onTestFinished }) => {
  const dir = mkdtempSync(join(tmpdir(), "flyck-outbox-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const file = (key: string) => join(dir, key);
  const storageKey = "flyck.offline-mutations";
  const attempts: unknown[] = [];
  const effects = new Set<unknown>();
  const releases: (() => void)[] = [];
  const snapshots: unknown[] = [];
  const start = () => {
    setMutationStorage({
      getItem: (key) => (existsSync(file(key)) ? readFileSync(file(key), "utf8") : undefined),
      setItem: (key, value) => writeFileSync(file(key), value),
      removeItem: (key) => rmSync(file(key), { force: true }),
    });
    return createOutbox({
      queryClient: new QueryClient(),
      handlers: {
        save: async (_value: number, context: { meta?: Record<string, unknown> }) => {
          const id = context.meta?.offlineMutationId;
          snapshots.push(JSON.parse(readFileSync(file(storageKey), "utf8")));
          attempts.push(id);
          effects.add(id);
          if (attempts.length <= 2) await new Promise<void>((resolve) => releases.push(resolve));
        },
      },
    });
  };
  network(true);
  const options = { idempotencyKey: "order-27" };
  for (let run = 0; run < 3; run++) {
    const box = start();
    if (run === 0) await box.enqueue("save", 27, options);
    if (run === 1) {
      await tick();
      expect(attempts).toHaveLength(2);
      await box.enqueue("save", 27, options);
    }
    await tick();
    expect(attempts).toHaveLength(run + 1);
    expect(snapshots[run]).toMatchObject([
      { meta: { offlineMutationId: "order-27" }, state: { status: "pending", variables: 27 } },
    ]);
    box.dispose();
  }
  expect(existsSync(file(storageKey))).toBe(false);
  const last = start();
  for (const release of releases) release();
  await tick();
  expect(attempts).toEqual(["order-27", "order-27", "order-27"]);
  expect([...effects]).toEqual(["order-27"]);
  last.dispose();
});

it("coalesces matching queued retries across clients and rejects collisions and retained failures", async () => {
  network(false);
  const data = new Map<string, string>();
  setMutationStorage({
    getItem: (key) => data.get(key),
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  });
  const save = vi.fn(async (_value: { a: number; b: number }) => {
    throw { status: 412 };
  });
  const start = () =>
    createOutbox({ queryClient: new QueryClient(), handlers: { save, other: save }, onError: vi.fn() });
  const first = start();
  const second = start();
  const options = { idempotencyKey: "save-1" };
  const value = { a: 1, b: 2 };
  await first.enqueue("save", value, options);
  await second.enqueue("save", { b: 2, a: 1 }, options);
  await expect(second.enqueue("save", value, { idempotencyKey: " " })).rejects.toThrow("nonempty");
  await expect(second.enqueue("save", { ...value, b: 3 }, options)).rejects.toThrow("different operation");
  await expect(second.enqueue("other", value, options)).rejects.toThrow("different operation");
  await first.enqueue("save", value);
  await first.enqueue("save", value);
  const rows = JSON.parse([...data.values()][0]!);
  expect(rows).toHaveLength(3);
  expect(new Set(rows.map((row: any) => row.meta.offlineMutationId)).size).toBe(3);
  network(true);
  await tick();
  expect(save).toHaveBeenCalledTimes(3);
  first.dispose();
  second.dispose();
  const third = start();
  await expect(third.enqueue("save", value, options)).rejects.toThrow("previously failed");
  await tick();
  expect(save).toHaveBeenCalledTimes(3);
  third.dispose();
});

it("reuses the generated key if local cleanup fails after server success", async () => {
  network(true);
  const data = new Map<string, string>();
  const diskError = new Error("interrupted cleanup");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const ids: unknown[] = [];
  const start = (interrupt: boolean) => {
    setMutationStorage({
      getItem: (key) => data.get(key),
      setItem: (key, value) => void data.set(key, value),
      removeItem(key) {
        if (interrupt) throw diskError;
        data.delete(key);
      },
    });
    return createOutbox({
      queryClient: new QueryClient(),
      handlers: {
        save: async (_value: number, { meta }) => {
          ids.push(meta?.offlineMutationId);
        },
      },
    });
  };
  try {
    const first = start(true);
    await first.enqueue("save", 27);
    await tick();
    first.dispose();
    expect(log).toHaveBeenCalledWith(expect.any(String), diskError);
    expect(data.size).toBe(1);
    const next = start(false);
    await tick();
    next.dispose();
    expect(ids[0]).toEqual(expect.any(String));
    expect(ids).toEqual([ids[0], ids[0]]);
    expect(data.size).toBe(0);
  } finally {
    log.mockRestore();
  }
});
