import { afterEach, expect, it, mock } from "bun:test";
import { MutationObserver, QueryClient } from "@tanstack/query-core";

// There is no native runtime under Bun; the queue keeps its state in the storage given below.
mock.module("nitro-core", () => ({
  NitroModules: {
    getHybridClass: (name: string) => {
      throw new Error(`No native module in unit tests: ${name}`);
    },
  },
}));
const { connectOfflineMutations, setMutationStorage } = await import("nitro-router/state");
const { CHANGE, changeQueue } = await import("../src/queue");
import type { Change } from "../src/logic";

const create: Change = {
  op: "create",
  todo: { id: "t1", title: "Milk", done: false, createdAt: 1 },
};
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

afterEach(() => setMutationStorage(undefined));

it("a create that fails while online stays queued, is retried, and is still there after a relaunch", async () => {
  const disk = new Map<string, string>();
  setMutationStorage({
    getItem: (k) => disk.get(k),
    setItem: (k, v) => void disk.set(k, v),
    removeItem: (k) => void disk.delete(k),
  });
  let calls = 0;
  const first = new QueryClient();
  first.setMutationDefaults(CHANGE, {
    ...changeQueue,
    mutationFn: async () => {
      calls++;
      throw new Error("server down");
    },
  });
  const stop = connectOfflineMutations(first);
  void new MutationObserver<void, Error, Change>(first, { mutationKey: CHANGE }).mutate(create).catch(() => {});
  await wait(50);
  // Still queued and stored, waiting for its next attempt.
  expect(first.getMutationCache().getAll()).toHaveLength(1);
  expect(disk.size).toBe(1);
  await wait(1100);
  expect(calls).toBeGreaterThanOrEqual(2);
  stop();
  first.clear();

  // Relaunch: a new client reads the stored change and sends it once the server is back.
  const sent: Change[] = [];
  const second = new QueryClient();
  second.setMutationDefaults(CHANGE, {
    ...changeQueue,
    mutationFn: async (change: Change) => void sent.push(change),
  });
  const stopSecond = connectOfflineMutations(second);
  await wait(50);
  expect(sent).toEqual([create]);
  expect(disk.size).toBe(0);
  stopSecond();
}, 10_000);
