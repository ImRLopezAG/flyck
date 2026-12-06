import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { onlineManager } from "@tanstack/query-core";
import { createRootRoute, createRoute } from "nitro-router";
import { useSyncStatus } from "nitro-router/state";
import { renderRouter } from "nitro-router/testing";
import { API_URL } from "../src/config";
import { shopping } from "../src/shopping";
import { todos, queryClient } from "../src/todos";
import type { ListSnapshot } from "../src/listStore";

// The todo example against its real modules and the dev server from `bun run server`
// (on the Android emulator also `adb reverse tcp:8793 tcp:8793`). Going offline drives both the
// router's network state and TanStack Query's onlineManager, as the app's entry does.

interface Logged {
  seq: number;
  method: string;
  list: string;
  id: string;
  key?: string;
  applied: boolean;
}

const stamp = Date.now().toString(36);
const seen: { status?: { pending: number; failed: number }; todos?: ListSnapshot; shopping?: ListSnapshot } = {};

function Probe() {
  const status = useSyncStatus();
  seen.status = { pending: status.pending, failed: status.failed };
  seen.todos = todos.useList();
  seen.shopping = shopping.useList();
  return <Text>{`pending ${status.pending}`}</Text>;
}

function routeTree() {
  const root = createRootRoute();
  return root.addChildren([createRoute({ getParentRoute: () => root, path: "/", component: Probe })]);
}

async function render() {
  await fetch(`${API_URL}/dev/reset`, { method: "POST" });

  // As the app's provider does: a mounted client resumes paused mutations once back online.
  queryClient.mount();
  const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/", context: { queryClient } });
  return {
    app,
    setOnline: (isConnected: boolean) => {
      app.setNetwork({ isConnected });
      onlineManager.setOnline(isConnected);
    },
  };
}

const writes = async () => (await (await fetch(`${API_URL}/dev/log`)).json()) as Logged[];
const todo = (id: string, title: string, createdAt = Date.now()) => ({ id, title, done: false, createdAt });

describe("todo-rest example", () => {
  it("a todo added offline waits as a paused mutation, then reaches the server once online", async () => {
    const { app, setOnline } = await render();
    // The REST list loads from the server: the seed has six todos.
    await waitFor(() => expect(seen.todos?.items.length).toBeGreaterThanOrEqual(6));
    // Changes the app itself left queued on this device are not this test's; count from here.
    const base = seen.status?.pending ?? 0;

    setOnline(false);
    const id = `offline-${stamp}`;
    todos.add(todo(id, "Added offline"));
    // useSyncStatus counts it as pending, and the list shows it, marked as waiting.
    await waitFor(() => expect(seen.status?.pending).toBe(base + 1));
    expect(seen.todos?.items.find((item) => item.id === id)?.waiting).toBe(true);
    expect(await writes()).toEqual([]);

    setOnline(true);
    await waitFor(() => expect(seen.status?.pending).toBe(base));
    const sent = (await writes()).filter((write) => write.id === id);
    expect(sent.map((write) => [write.method, write.applied])).toEqual([["POST", true]]);
    // The idempotency key is the offline mutation id.
    expect(typeof sent[0]?.key).toBe("string");
    await waitFor(() => expect(seen.todos?.items.find((item) => item.id === id)?.waiting).toBe(false));
    queryClient.unmount();
    app.expectInSync();
  });

  it("a todo completed and another deleted offline are sent in order once online", async () => {
    const { setOnline } = await render();
    await waitFor(() => expect(seen.todos?.items.length).toBeGreaterThanOrEqual(6));
    const base = seen.status?.pending ?? 0;
    setOnline(false);
    todos.toggle("seed-1", true);
    todos.remove("seed-2");
    await waitFor(() => expect(seen.status?.pending).toBe(base + 2));
    expect(seen.todos?.items.find((item) => item.id === "seed-1")?.done).toBe(true);
    expect(seen.todos?.items.some((item) => item.id === "seed-2")).toBe(false);
    setOnline(true);
    await waitFor(() => expect(seen.status?.pending).toBe(base));
    expect(
      (await writes()).filter((write) => write.id.startsWith("seed-")).map((write) => [write.method, write.id]),
    ).toEqual([
      ["PATCH", "seed-1"],
      ["DELETE", "seed-2"],
    ]);
    queryClient.unmount();
  });

  it("shopping todos created offline in the local collection reach the server in order once online", async () => {
    const { setOnline } = await render();
    setOnline(false);
    const ids = ["one", "two", "three"].map((name) => `${name}-${stamp}`);
    const before = seen.status?.pending ?? 0;
    ids.forEach((id, index) => shopping.add(todo(id, `Item ${index + 1}`, Date.now() + index)));
    // The local collection shows them at once, while the outbox holds them.
    await waitFor(() => expect(seen.shopping?.items.filter((item) => ids.includes(item.id))).toHaveLength(3));
    await waitFor(() => expect(seen.status?.pending).toBe(before + 3));
    expect(seen.shopping?.items.filter((item) => ids.includes(item.id)).every((item) => item.waiting)).toBe(true);
    expect((await writes()).filter((write) => ids.includes(write.id))).toEqual([]);

    setOnline(true);
    await waitFor(() => expect(seen.status?.pending).toBe(before));
    const sent = (await writes()).filter((write) => ids.includes(write.id));
    expect(sent.map((write) => [write.method, write.list, write.id])).toEqual(
      ids.map((id) => ["POST", "shopping", id]),
    );
    expect(new Set(sent.map((write) => write.key)).size).toBe(3);
    await waitFor(() =>
      expect(seen.shopping?.items.filter((item) => ids.includes(item.id)).some((item) => item.waiting)).toBe(false),
    );
    const stored = (await (await fetch(`${API_URL}/api/shopping`)).json()) as { id: string }[];
    expect(ids.every((id) => stored.some((item) => item.id === id))).toBe(true);
    queryClient.unmount();
  });
});
