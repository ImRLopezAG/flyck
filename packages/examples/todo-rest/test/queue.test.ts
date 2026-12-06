import { afterEach, expect, it, mock } from "bun:test";
import { MutationObserver, onlineManager, QueryClient } from "@tanstack/query-core";

// There is no native runtime under Bun; the queue keeps its state in the storage given below.
mock.module("nitro-core", () => ({
  NitroModules: {
    getHybridClass: (name: string) => {
      throw new Error(`No native module in unit tests: ${name}`);
    },
  },
}));
const { connectOfflineMutations, setMutationStorage } = await import("nitro-router/state");
const { CHANGE, changeQueue, sendChange } = await import("../src/queue");
import type { Change } from "../src/logic";

const create: Change = {
  op: "create",
  todo: { id: "t1", title: "Milk", done: false, createdAt: 1 },
};
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

afterEach(() => {
  setMutationStorage(undefined);
  onlineManager.setOnline(true);
});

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

it("an edit queued while the create was in flight keeps the create first when a later edit arrives", async () => {
  const disk = new Map<string, string>();
  setMutationStorage({
    getItem: (k) => disk.get(k),
    setItem: (k, v) => void disk.set(k, v),
    removeItem: (k) => void disk.delete(k),
  });
  const sent: Change[] = [];
  let dropCreate!: () => void;
  const client = new QueryClient();
  client.setMutationDefaults(CHANGE, {
    ...changeQueue,
    mutationFn: async (change: Change) => {
      if (change.op === "create" && dropCreate === undefined) {
        // The first attempt is cut off before the server stores the todo.
        await new Promise<void>((_, reject) => {
          dropCreate = () => reject(new Error("connection lost"));
        });
      }
      sent.push(change);
    },
  });
  const stop = connectOfflineMutations(client);
  sendChange(client, create);
  await wait(10);
  // The create is on its way, so this edit queues behind it instead of folding in.
  sendChange(client, { op: "toggle", id: "t1", done: true });
  await wait(10);
  onlineManager.setOnline(false);
  dropCreate();
  // After its retry delay the create finds no network and pauses.
  await wait(2200);
  // The create now waits, unsent, with the first edit behind it; this edit must not jump ahead.
  sendChange(client, { op: "toggle", id: "t1", done: false });
  await wait(10);
  const stored = JSON.parse(disk.get("nitro-router.offline-mutations")!) as { state: { variables: Change } }[];
  expect(stored.map((entry) => entry.state.variables.op)).toEqual(["create", "toggle", "toggle"]);
  onlineManager.setOnline(true);
  await client.resumePausedMutations();
  await wait(50);
  expect(sent).toEqual([create, { op: "toggle", id: "t1", done: true }, { op: "toggle", id: "t1", done: false }]);
  stop();
}, 10_000);

it("deleting a todo whose create never reached the server drops its queued edits too", async () => {
  const disk = new Map<string, string>();
  let saves: string[][] | undefined;
  setMutationStorage({
    getItem: (k) => disk.get(k),
    setItem: (k, v) => {
      disk.set(k, v);
      const entries = JSON.parse(v) as { state: { variables: Change } }[];
      saves?.push(entries.map((entry) => entry.state.variables.op));
    },
    removeItem: (k) => {
      disk.delete(k);
      saves?.push([]);
    },
  });
  const sent: Change[] = [];
  let dropCreate!: () => void;
  const client = new QueryClient();
  client.setMutationDefaults(CHANGE, {
    ...changeQueue,
    mutationFn: async (change: Change) => {
      if (change.op === "create" && dropCreate === undefined) {
        await new Promise<void>((_, reject) => {
          dropCreate = () => reject(new Error("connection lost"));
        });
      }
      sent.push(change);
    },
  });
  const stop = connectOfflineMutations(client);
  sendChange(client, create);
  await wait(10);
  sendChange(client, { op: "toggle", id: "t1", done: true });
  await wait(10);
  onlineManager.setOnline(false);
  dropCreate();
  await wait(2200);
  // The create waits unsent with an edit behind it; deleting the todo drops both, in one save.
  saves = [];
  sendChange(client, { op: "remove", id: "t1" });
  await wait(10);
  // An app kill after any save restores the create with its edit, or neither: never an orphan edit.
  expect(saves.length).toBeGreaterThan(0);
  for (const save of saves) expect([["create", "toggle"], []]).toContainEqual(save);
  const stored = JSON.parse(disk.get("nitro-router.offline-mutations") ?? "[]") as unknown[];
  expect(stored).toEqual([]);
  onlineManager.setOnline(true);
  await client.resumePausedMutations();
  await wait(50);
  expect(sent).toEqual([]);
  stop();
}, 10_000);
