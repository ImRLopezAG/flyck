import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { MutationObserver, onlineManager, QueryClient } from "@tanstack/query-core";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { reportNetwork, resetNetwork } from "./network";
import {
  cancelOfflineMutation,
  connectOfflineMutations,
  replaceOfflineMutation,
  resetSyncStatus,
  setMutationStorage,
  useSyncStatus,
} from "./sync";

const key = "flyck.offline-mutations";
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const network = (isConnected: boolean) => {
  onlineManager.setOnline(isConnected);
  reportNetwork({ isConnected, type: isConnected ? "wifi" : "none", isExpensive: false });
};
afterEach(() => {
  resetNetwork();
  resetSyncStatus();
  setMutationStorage(undefined);
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

it("retains an in-flight replay across kills with the same server deduplication identity", async () => {
  const data = new Map<string, string>();
  setMutationStorage({
    getItem: (k) => data.get(k),
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  });
  network(false);
  const first = new QueryClient();
  let finish!: () => void;
  const ids: unknown[] = [];
  first.setMutationDefaults(["write"], {
    mutationFn: async (_, context) => {
      ids.push(context.meta?.offlineMutationId);
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
    },
  });
  const stop = connectOfflineMutations(first);
  void new MutationObserver(first, { mutationKey: ["write"] }).mutate().catch(() => {});
  await tick();
  network(true);
  await tick();
  expect(first.getMutationCache().getAll()[0]!.state.isPaused).toBe(false);
  expect(JSON.parse(data.get(key)!)).toHaveLength(1);
  expect(ids[0]).toEqual(expect.any(String));
  stop();
  network(false);
  const second = new QueryClient();
  second.setMutationDefaults(["write"], {
    mutationFn: async (_, context) => {
      ids.push(context.meta?.offlineMutationId);
    },
  });
  const stopSecond = connectOfflineMutations(second);
  network(true);
  await tick();
  expect(ids).toEqual([ids[0], ids[0]]);
  expect(data.has(key)).toBe(false);
  stopSecond();
  finish();
  await tick();
});

it("keeps terminal failures durable and does not silently retry them on restart", async () => {
  vi.useFakeTimers();
  const data = new Map<string, string>();
  setMutationStorage({
    getItem: (k) => data.get(k),
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  });
  network(false);
  const first = new QueryClient();
  const fn = vi.fn(async () => {
    throw new Error("unavailable");
  });
  first.setMutationDefaults(["write"], { mutationFn: fn });
  const stop = connectOfflineMutations(first);
  void new MutationObserver(first, { mutationKey: ["write"] }).mutate().catch(() => {});
  await vi.advanceTimersByTimeAsync(0);
  network(true);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(fn).toHaveBeenCalledTimes(6);
  expect(JSON.parse(data.get(key)!)[0].state.status).toBe("error");
  first.getMutationCache().remove(first.getMutationCache().getAll()[0]!);
  const Failed = () => String(useSyncStatus().failed);
  expect(renderToString(createElement(Failed))).toBe("1");
  stop();
  const second = new QueryClient();
  second.setMutationDefaults(["write"], { mutationFn: fn });
  const stopSecond = connectOfflineMutations(second);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(fn).toHaveBeenCalledTimes(6);
  expect(second.getMutationCache().getAll()[0]!.state.status).toBe("error");
  stopSecond();
});

const memoryStorage = () => {
  const data = new Map<string, string>();
  setMutationStorage({
    getItem: (k) => data.get(k),
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  });
  return data;
};

// A first write that keeps failing holds the next write in the queue, paused behind it.
async function blockedQueue(sent: unknown[]) {
  const client = new QueryClient();
  client.setMutationDefaults(["write"], {
    scope: { id: "flyck/offline" },
    mutationFn: async (value: string) => {
      if (value === "A") throw new Error("unavailable");
      sent.push(value);
    },
  });
  const stop = connectOfflineMutations(client);
  const write = (value: string) =>
    void new MutationObserver<void, Error, string>(client, { mutationKey: ["write"] }).mutate(value).catch(() => {});
  write("A");
  await tick();
  write("B");
  await tick();
  const b = client
    .getMutationCache()
    .getAll()
    .find((mutation) => mutation.state.variables === "B")!;
  return { client, stop, write, b };
}

async function relaunch(sent: unknown[]) {
  const client = new QueryClient();
  client.setMutationDefaults(["write"], {
    mutationFn: async (value: string) => {
      sent.push(value);
    },
  });
  const stop = connectOfflineMutations(client);
  await tick();
  await tick();
  stop();
}

it("does not send a queued write that was cancelled before delivery, also after a relaunch", async () => {
  const data = memoryStorage();
  const sent: unknown[] = [];
  const { client, stop, b } = await blockedQueue(sent);
  expect(b.state.isPaused).toBe(true);
  cancelOfflineMutation(client, b);
  await tick();
  const saved = JSON.parse(data.get(key)!) as { state: { variables: unknown } }[];
  expect(saved.map((entry) => entry.state.variables)).toEqual(["A"]);
  stop();
  client.clear();
  await relaunch(sent);
  expect(sent).toEqual(["A"]);
});

it("keeps a write the app only removes from the cache, and delivers it after a relaunch", async () => {
  const data = memoryStorage();
  const sent: unknown[] = [];
  const { client, stop } = await blockedQueue(sent);
  client.getMutationCache().clear();
  await tick();
  const saved = JSON.parse(data.get(key)!) as { state: { variables: unknown } }[];
  expect(saved.map((entry) => entry.state.variables)).toEqual(["A", "B"]);
  stop();
  await relaunch(sent);
  expect(sent).toEqual(["A", "B"]);
});

it("starts no attempt after a cancel made during retry backoff", async () => {
  vi.useFakeTimers();
  const data = memoryStorage();
  const client = new QueryClient();
  let sends = 0;
  client.setMutationDefaults(["write"], {
    scope: { id: "flyck/offline" },
    mutationFn: async () => {
      sends++;
      throw new Error("unavailable");
    },
  });
  const stop = connectOfflineMutations(client);
  let settled: unknown;
  new MutationObserver(client, { mutationKey: ["write"] }).mutate().catch((error: unknown) => {
    settled = error;
  });
  await vi.advanceTimersByTimeAsync(10);
  expect(sends).toBe(1);
  const [mutation] = client.getMutationCache().getAll();
  cancelOfflineMutation(client, mutation!);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(sends).toBe(1);
  expect(settled).toBeInstanceOf(Error);
  expect(data.has(key)).toBe(false);
  stop();
});

it("keeps only the replacement when a queued write is replaced before delivery", async () => {
  const data = memoryStorage();
  const sent: unknown[] = [];
  const { client, stop, b } = await blockedQueue(sent);
  // The write is the last unfinished one in its queue, so it is replaced.
  expect(replaceOfflineMutation(client, b, "B2")).toBeDefined();
  await tick();
  const saved = JSON.parse(data.get(key)!) as { state: { variables: unknown } }[];
  expect(saved.map((entry) => entry.state.variables)).toEqual(["A", "B2"]);
  stop();
  client.clear();
  await relaunch(sent);
  expect(sent).toEqual(["A", "B2"]);
});

it("stores the old or the new write at every step of a replacement, never neither", async () => {
  const data = new Map<string, string>();
  const snapshots: string[] = [];
  setMutationStorage({
    getItem: (k) => data.get(k),
    setItem: (k, v) => {
      snapshots.push(v);
      data.set(k, v);
    },
    removeItem: (k) => {
      snapshots.push("[]");
      data.delete(k);
    },
  });
  const sent: unknown[] = [];
  const { client, stop, b } = await blockedQueue(sent);
  snapshots.length = 0;
  // Every write the replacement makes is a moment the process could die at.
  replaceOfflineMutation(client, b, "B2");
  await tick();
  expect(snapshots.length).toBeGreaterThan(0);
  for (const text of snapshots) {
    const values = (JSON.parse(text) as { state: { variables: unknown } }[]).map((entry) => entry.state.variables);
    expect(values.filter((value) => value === "B" || value === "B2")).toHaveLength(1);
  }
  // A crash after the first write: relaunching from it sends exactly one of the two.
  data.set(key, snapshots[0]!);
  stop();
  client.clear();
  await relaunch(sent);
  expect(sent.filter((value) => value === "B" || value === "B2")).toHaveLength(1);
});

it("sends a replacement through the write's own function when the key has no defaults", async () => {
  memoryStorage();
  network(false);
  const client = new QueryClient();
  const sent: unknown[] = [];
  const stop = connectOfflineMutations(client);
  const old = client.getMutationCache().build(client, {
    mutationKey: ["outbox", "create"],
    scope: { id: "flyck/offline" },
    mutationFn: async (value: unknown) => void sent.push(value),
  });
  void old.execute("B").catch(() => {});
  await tick();
  replaceOfflineMutation(client, old, "B2");
  network(true);
  await tick();
  await tick();
  expect(sent).toEqual(["B2"]);
  stop();
});

it("forgets a failed write the app cancels, but keeps one Query drops by itself", async () => {
  vi.useFakeTimers();
  const data = memoryStorage();
  const client = new QueryClient();
  client.setMutationDefaults(["write"], {
    scope: { id: "flyck/offline" },
    mutationFn: async () => {
      throw Object.assign(new Error("gone"), { status: 410 });
    },
  });
  const stop = connectOfflineMutations(client);
  const write = () => void new MutationObserver(client, { mutationKey: ["write"] }).mutate().catch(() => {});
  write();
  await vi.runAllTimersAsync();
  const [first] = client.getMutationCache().getAll();
  expect(first!.state.status).toBe("error");
  // Query garbage-collecting a failure is not a cancel: it stays saved.
  client.getMutationCache().remove(first!);
  expect(JSON.parse(data.get(key)!)).toHaveLength(1);
  write();
  await vi.runAllTimersAsync();
  const [second] = client.getMutationCache().getAll();
  cancelOfflineMutation(client, second!);
  expect(client.getMutationCache().getAll()).toHaveLength(0);
  expect(JSON.parse(data.get(key)!)).toHaveLength(1);
  stop();
});

it("fails a write the server refuses for good at once, so later writes are not held up", async () => {
  vi.useFakeTimers();
  memoryStorage();
  const client = new QueryClient();
  const calls: string[] = [];
  client.setMutationDefaults(["write"], {
    scope: { id: "flyck/offline" },
    mutationFn: async (value: string) => {
      calls.push(value);
      if (value === "bad") throw Object.assign(new Error("bad request"), { status: 400 });
    },
  });
  const stop = connectOfflineMutations(client);
  const write = (value: string) =>
    void new MutationObserver<void, Error, string>(client, { mutationKey: ["write"] }).mutate(value).catch(() => {});
  write("bad");
  write("next");
  await vi.advanceTimersByTimeAsync(50);
  expect(calls).toEqual(["bad", "next"]);
  stop();
});

it("does not replace a write with a later write queued behind it, so order and delivery stay intact", async () => {
  const data = memoryStorage();
  network(false);
  const client = new QueryClient();
  const sent: unknown[] = [];
  client.setMutationDefaults(["write"], {
    scope: { id: "flyck/offline" },
    mutationFn: async (value: string) => void sent.push(value),
  });
  const stop = connectOfflineMutations(client);
  const write = (value: string) =>
    void new MutationObserver<void, Error, string>(client, { mutationKey: ["write"] }).mutate(value).catch(() => {});
  write("create");
  await tick();
  write("update");
  await tick();
  const create = client
    .getMutationCache()
    .getAll()
    .find((mutation) => mutation.state.variables === "create")!;
  expect(replaceOfflineMutation(client, create, "create2")).toBeUndefined();
  await tick();
  const saved = JSON.parse(data.get(key)!) as { state: { variables: unknown } }[];
  expect(saved.map((entry) => entry.state.variables)).toEqual(["create", "update"]);
  network(true);
  await tick();
  await tick();
  await tick();
  expect(sent).toEqual(["create", "update"]);
  expect(data.has(key)).toBe(false);
  stop();
});

it("warns once in development when the queue is changed on a client that was never connected", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    const client = new QueryClient();
    const mutation = client.getMutationCache().build(client, { mutationKey: ["write"] });
    expect(replaceOfflineMutation(client, mutation, "x")).toBeUndefined();
    cancelOfflineMutation(client, mutation);
    replaceOfflineMutation(client, mutation, "y");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain("connectOfflineMutations");
  } finally {
    warn.mockRestore();
  }
});

it("saves the other paused writes when one has variables that can't be serialised", async () => {
  const data = new Map<string, string>();
  setMutationStorage({
    getItem: (k) => data.get(k),
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  });
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  network(false);
  const client = new QueryClient();
  client.setMutationDefaults(["write"], { mutationFn: async () => {} });
  const stop = connectOfflineMutations(client);
  void new MutationObserver(client, { mutationKey: ["write"] }).mutate({ ok: 1 } as never).catch(() => {});
  void new MutationObserver(client, { mutationKey: ["write"] }).mutate({ bad: 1n } as never).catch(() => {});
  await tick();
  expect(JSON.parse(data.get(key)!)).toHaveLength(1);
  stop();
  error.mockRestore();
});

it("cancels a failed write by its offlineMutationId after Query removed its mutation", async () => {
  vi.useFakeTimers();
  const data = memoryStorage();
  network(false);
  const client = new QueryClient();
  client.setMutationDefaults(["write"], {
    mutationFn: async () => {
      throw new Error("unavailable");
    },
  });
  const stop = connectOfflineMutations(client);
  void new MutationObserver(client, { mutationKey: ["write"] }).mutate().catch(() => {});
  await vi.advanceTimersByTimeAsync(0);
  network(true);
  await vi.advanceTimersByTimeAsync(120_000);
  const mutation = client.getMutationCache().getAll()[0]!;
  const id = mutation.options.meta!.offlineMutationId as string;
  client.getMutationCache().remove(mutation);
  expect(data.has(key)).toBe(true);
  cancelOfflineMutation(client, id);
  expect(data.has(key)).toBe(false);
  stop();
});

it("serializes a backlog once during restore and keeps every deduplication ID", () => {
  const data = memoryStorage();
  network(false);
  const saved = Array.from({ length: 100 }, (_, i) => ({
    mutationKey: ["write"],
    scope: { id: "flyck/offline" },
    meta: { offlineMutationId: String(i) },
    state: { status: "pending", isPaused: true, submittedAt: i, variables: i },
  }));
  data.set(key, JSON.stringify(saved));
  const client = new QueryClient();
  const stringify = vi.spyOn(JSON, "stringify");
  try {
    const stop = connectOfflineMutations(client);
    const serializations = stringify.mock.calls.filter(([item]) => item?.mutationKey && item?.state);
    expect(serializations).toHaveLength(saved.length);
    expect(client.getMutationCache().getAll()).toHaveLength(saved.length);
    expect(JSON.parse(data.get(key)!)).toEqual(saved);
    stop();
  } finally {
    stringify.mockRestore();
  }
});

it("keeps separate clients' writes across disconnect, cancellation and restart without duplicate replay", async () => {
  const data = memoryStorage();
  network(false);
  const first = new QueryClient();
  const second = new QueryClient();
  const enqueue = (client: QueryClient, value: string) => {
    const mutation = client
      .getMutationCache()
      .build(client, { mutationKey: ["write"], mutationFn: async (text: string) => text });
    void mutation.execute(value).catch(() => {});
    return mutation;
  };
  const stopFirst = connectOfflineMutations(first);
  enqueue(first, "A");
  const stopSecond = connectOfflineMutations(second);
  expect(second.getMutationCache().getAll()).toHaveLength(0);
  const cancelled = enqueue(second, "cancel");
  await tick();
  expect(JSON.parse(data.get(key)!)).toHaveLength(2);
  stopFirst();
  cancelOfflineMutation(second, cancelled);
  enqueue(second, "B");
  await tick();
  expect(JSON.parse(data.get(key)!)).toHaveLength(2);
  stopSecond();
  const sent: unknown[] = [];
  const restarted = new QueryClient();
  restarted.setMutationDefaults(["write"], { mutationFn: async (value) => void sent.push(value) });
  const stop = connectOfflineMutations(restarted);
  network(true);
  await tick();
  expect(sent).toEqual(["A", "B"]);
  expect(data.has(key)).toBe(false);
  stop();
});

it("encodes only new writes and cancels a group of IDs with a bounded number of cache reads", () => {
  const data = memoryStorage();
  network(false);
  const client = new QueryClient();
  const stop = connectOfflineMutations(client);
  const cache = client.getMutationCache();
  const encode = vi.spyOn(JSON, "stringify");
  const reads = vi.spyOn(cache, "getAll");
  try {
    const ids: string[] = [];
    for (let index = 0; index < 50; index++) {
      const mutation = cache.build(client, { mutationKey: ["write"], mutationFn: async (n: number) => n });
      void mutation.execute(index).catch(() => {});
      ids.push(mutation.options.meta!.offlineMutationId as string);
      expect(JSON.parse(data.get(key)!)).toHaveLength(index + 1);
    }
    expect(encode.mock.calls.filter(([item]) => item?.mutationKey && item?.state)).toHaveLength(50);
    reads.mockClear();
    cancelOfflineMutation(client, ids.slice(0, 40));
    expect(reads.mock.calls.length).toBeLessThanOrEqual(2);
    expect(JSON.parse(data.get(key)!).map((row: { state: { variables: number } }) => row.state.variables)).toEqual(
      Array.from({ length: 10 }, (_, i) => 40 + i),
    );
  } finally {
    reads.mockRestore();
    encode.mockRestore();
    stop();
  }
});

it("recovers valid writes from a partially damaged snapshot without replaying completed writes", async () => {
  const data = memoryStorage();
  network(false);
  const client = new QueryClient();
  const row = {
    mutationKey: ["write"],
    state: { status: "pending", submittedAt: 42, variables: "ok", isPaused: true },
  };
  data.set(key, JSON.stringify([null, {}, row, { ...row, state: { ...row.state, status: "success" } }]));
  const sent: unknown[] = [];
  client.setMutationDefaults(["write"], { mutationFn: async (value) => void sent.push(value) });
  const stop = connectOfflineMutations(client);
  expect(client.getMutationCache().getAll()).toHaveLength(1);
  network(true);
  await tick();
  expect(sent).toEqual(["ok"]);
  stop();
});

it("does not rebuild a still-live paused mutation when the same client reconnects", async () => {
  const data = memoryStorage();
  network(false);
  const client = new QueryClient();
  const send = vi.fn(async () => {});
  client.setMutationDefaults(["write"], { scope: { id: "flyck/offline" }, mutationFn: send });
  const stop = connectOfflineMutations(client);
  void new MutationObserver(client, { mutationKey: ["write"] }).mutate().catch(() => {});
  await tick();
  const original = client.getMutationCache().getAll()[0]!;
  stop();
  const disconnect = connectOfflineMutations(client);
  try {
    expect(client.getMutationCache().getAll()).toEqual([original]);
    network(true);
    await tick();
    expect(send).toHaveBeenCalledOnce();
    expect(data.has(key)).toBe(false);
  } finally {
    disconnect();
  }
});

it("prevents a second Query mutation from overwriting a pending ID", async () => {
  const data = memoryStorage();
  network(false);
  const client = new QueryClient();
  const stop = connectOfflineMutations(client);
  const send = vi.fn(async (n: number) => n);
  const write = (n: number) =>
    new MutationObserver(client, {
      mutationKey: ["write"],
      meta: { offlineMutationId: "unique" },
      mutationFn: send,
    }).mutate(n);
  const original = write(1);
  await expect(write(2)).rejects.toThrow("outstanding write");
  expect(JSON.parse(data.get(key)!)).toMatchObject([{ state: { variables: 1 } }]);
  network(true);
  await original;
  expect(send).toHaveBeenCalledOnce();
  expect(data.has(key)).toBe(false);
  stop();
});

it("cancels the queued owner when an unrelated online mutation has the same metadata", async () => {
  const data = memoryStorage();
  network(true);
  const client = new QueryClient();
  const stop = connectOfflineMutations(client);
  const meta = { offlineMutationId: "shared" };
  const queued = client.getMutationCache().build(client, {
    mutationKey: ["queued"],
    scope: { id: "flyck/offline" },
    meta,
    mutationFn: async () => {
      throw { status: 412 };
    },
  });
  await expect(queued.execute(undefined)).rejects.toMatchObject({ status: 412 });
  const online = client.getMutationCache().build(client, {
    mutationKey: ["online"],
    meta,
    mutationFn: async () => {},
  });
  await online.execute(undefined);
  expect(data.has(key)).toBe(true);
  cancelOfflineMutation(client, "shared");
  expect(client.getMutationCache().getAll()).toEqual([online]);
  expect(data.has(key)).toBe(false);
  stop();
});

it("cancels by ID during retry backoff after the mutation leaves the cache", async () => {
  vi.useFakeTimers();
  const data = memoryStorage();
  const client = new QueryClient();
  const send = vi.fn(async () => {
    throw new Error("unavailable");
  });
  client.setMutationDefaults(["write"], { scope: { id: "flyck/offline" }, mutationFn: send });
  const stop = connectOfflineMutations(client);
  let settled: unknown;
  void new MutationObserver(client, { mutationKey: ["write"] }).mutate().catch((error: unknown) => {
    settled = error;
  });
  await vi.advanceTimersByTimeAsync(10);
  expect(send).toHaveBeenCalledTimes(1);
  const mutation = client.getMutationCache().getAll()[0]!;
  const id = mutation.options.meta!.offlineMutationId as string;
  client.getMutationCache().remove(mutation);
  cancelOfflineMutation(client, id);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(send).toHaveBeenCalledTimes(1);
  expect(settled).toMatchObject({ name: "CancelledWriteError" });
  expect(data.has(key)).toBe(false);
  stop();
});
