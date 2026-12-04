import { MutationObserver, onlineManager, QueryClient } from "@tanstack/query-core";
import { expect, it, vi } from "vite-plus/test";
import { reportNetwork, resetNetwork } from "./network";
import { connectOfflineMutations, OFFLINE_SCOPE, setMutationStorage } from "./sync";

it("applies ordered replay and backoff to observers created while online without changing defaults", async () => {
  vi.useFakeTimers();
  const client = new QueryClient();
  const defaults = { retry: false as const };
  client.setDefaultOptions({ mutations: defaults });
  const calls: string[] = [];
  const write = async (value: string) => {
    calls.push(value);
    if (value === "one" && calls.length === 1) throw new Error("temporary");
  };
  const first = new MutationObserver(client, { mutationKey: ["write"], mutationFn: write });
  const second = new MutationObserver(client, { mutationKey: ["write"], mutationFn: write });
  const data = new Map<string, string>();
  setMutationStorage({
    getItem: (k) => data.get(k),
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  });
  const stop = connectOfflineMutations(client);
  try {
    onlineManager.setOnline(false);
    reportNetwork({ isConnected: false, type: "none", isExpensive: false });
    void first.mutate("one").catch(() => {});
    void second.mutate("two").catch(() => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(
      client
        .getMutationCache()
        .getAll()
        .map((m) => m.options.scope?.id),
    ).toEqual([OFFLINE_SCOPE, OFFLINE_SCOPE]);
    expect(client.getDefaultOptions().mutations).toBe(defaults);
    // React can refresh an existing observer's options while its mutation is paused.
    first.setOptions({ mutationKey: ["write"], mutationFn: write });
    second.setOptions({ mutationKey: ["write"], mutationFn: write });
    expect(
      client
        .getMutationCache()
        .getAll()
        .map((m) => m.options.scope?.id),
    ).toEqual([OFFLINE_SCOPE, OFFLINE_SCOPE]);
    onlineManager.setOnline(true);
    reportNetwork({ isConnected: true, type: "wifi", isExpensive: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toEqual(["one"]);
    expect(JSON.parse(data.get("nitro-router.offline-mutations")!)).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(999);
    expect(calls).toEqual(["one"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toEqual(["one", "one", "two"]);
    expect(data.size).toBe(0);
    // The same observer's next online mutation keeps its own execution policy.
    await second.mutate("online");
    expect(client.getMutationCache().getAll().at(-1)!.options.scope).toBeUndefined();
  } finally {
    stop();
    client.clear();
    setMutationStorage(undefined);
    resetNetwork();
    onlineManager.setOnline(true);
    vi.useRealTimers();
  }
});
