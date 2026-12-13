import "../../test/register";
import { expect, it, vi } from "vite-plus/test";
import { reportAppState } from "../state/appState";
import { createRouter } from "./createRouter";
import { preloadLink } from "./preload";
import { createRootRoute, createRoute } from "./route";

async function setup() {
  let finish!: (value: string) => void;
  const gate = new Promise<string>((resolve) => {
    finish = resolve;
  });
  const signals: AbortSignal[] = [];
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/" });
  const item = createRoute({
    getParentRoute: () => root,
    path: "item/$id",
    loader: ({ abortController }: { abortController: AbortController }) => {
      signals.push(abortController.signal);
      return gate;
    },
  } as never);
  const router = createRouter({ routeTree: root.addChildren([home, item]), windowId: "prediction-test" });
  await router.load();
  return { router, signals, finish };
}

const target = (id: string) => ({ to: "/item/$id", params: { id } });

it("deduplicates and bounds predictions, reserves intent capacity and retires background work", async () => {
  const { router, signals, finish } = await setup();
  for (const id of ["1", "1", "2", "3", "4"]) preloadLink(router, target(id));
  expect(router.predictions.pending).toBe(2);
  preloadLink(router, target("5"), true);
  preloadLink(router, target("6"), true);
  await vi.waitFor(() => expect(signals).toHaveLength(3));
  reportAppState(router.windowId, "background");
  await vi.waitFor(() => expect(router.predictions.pending).toBe(0));
  expect(signals.every((signal) => signal.aborted)).toBe(true);
  preloadLink(router, target("7"));
  expect(router.predictions.pending).toBe(0);
  finish("late");
  router.disconnect();
  preloadLink(router, target("8"));
  expect(router.predictions.pending).toBe(0);
});

it("ignores a superseded loader that resolves after the winner", async () => {
  const { router, signals, finish } = await setup();
  const slow = router.navigate(target("1") as never);
  await vi.waitFor(() => expect(signals).toHaveLength(1));
  await router.navigate({ to: "/" } as never);
  await vi.waitFor(() => expect(signals[0]?.aborted).toBe(true));
  finish("late");
  await slow;
  expect(router.state.matches.at(-1)?.routeId).toBe("/");
  router.disconnect();
});

it("disconnect cancels active work and drains registered resources once", async () => {
  const { router, signals, finish } = await setup();
  const cancel = vi.fn();
  router.lifetime.own(cancel);
  const slow = router.navigate(target("1") as never);
  await vi.waitFor(() => expect(signals).toHaveLength(1));
  router.disconnect();
  router.disconnect();
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(signals[0]?.aborted).toBe(true);
  finish("late");
  await slow;
  expect(router.state.matches.at(-1)?.routeId).toBe("/");
});

it("caps speculative cache entries and releases them under pressure", async () => {
  const { router, finish } = await setup();
  finish("cached");
  for (let id = 0; id < 20; id++) {
    preloadLink(router, target(String(id)));
    await vi.waitFor(() => expect(router.predictions.pending).toBe(0), { interval: 1 });
  }
  const cached = () => [...router._cache.values()].filter((match) => match.preload);
  expect(cached()).toHaveLength(16);
  router.predictions.release();
  expect(cached()).toHaveLength(0);
  expect(router.state.matches.at(-1)?.routeId).toBe("/");
  router.disconnect();
});
