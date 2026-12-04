import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { MutationObserver, onlineManager, QueryClient } from "@tanstack/query-core";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { reportNetwork, resetNetwork } from "./network";
import { connectOfflineMutations, resetSyncStatus, setMutationStorage, useSyncStatus } from "./sync";

const key = "nitro-router.offline-mutations";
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
