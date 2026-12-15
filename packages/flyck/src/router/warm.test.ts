import "../../test/register";
import { expect, it, vi } from "vite-plus/test";
import { reportAppState } from "../state/appState";
import { createRouter } from "./createRouter";
import { createLazyFileRoute } from "./lazyRoute";
import { preloadLink } from "./preload";
import { createRootRoute, createRoute } from "./route";
import { warmRoute } from "./warm";

let windows = 0;

/** A router whose `/item/$id` and `/other/$id` screens live in `.lazy` halves, counted as they load. */
async function setup(options: { warmRoutes?: false | { maxWarmed?: number; maxQueued?: number } } = {}) {
  const loads: string[] = [];
  const guarded: string[] = [];
  const componentPreload = vi.fn();
  let fail = false;
  const lazy = (id: string) => () => {
    loads.push(id);
    if (fail) return Promise.reject(new Error("chunk failed"));
    return Promise.resolve(
      createLazyFileRoute(id)({ component: Object.assign(() => null, { preload: componentPreload }) }),
    );
  };
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/" });
  const screens = ["item", "other", "third", "fourth", "fifth"].map((name) =>
    createRoute({
      getParentRoute: () => root,
      path: `${name}/$id`,
      beforeLoad: () => void guarded.push(`beforeLoad ${name}`),
      loader: () => void guarded.push(`loader ${name}`),
    } as never).lazy(lazy(`/${name}/$id`) as never),
  );
  const windowId = `warm-test-${windows++}`;
  reportAppState(windowId, "active");
  const router = createRouter({ routeTree: root.addChildren([home, ...screens]), windowId, ...options });
  await router.load();
  return {
    router,
    loads,
    guarded,
    componentPreload,
    failNext: (value: boolean) => {
      fail = value;
    },
  };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 10));
const to = (name: string, id = "1") => ({ to: `/${name}/$id`, params: { id } });

it("warms screen code on a later turn, without guards, loaders or a second evaluation", async () => {
  const { router, loads, guarded } = await setup();
  warmRoute(router, to("item"));
  warmRoute(router, to("item", "2"));
  warmRoute(router, "/item/3?tab=private#x");
  // Nothing runs in the turn that predicted the navigation.
  expect(loads).toEqual([]);
  await vi.waitFor(() => expect(loads).toEqual(["/item/$id"]));
  expect(router.warmer?.warmed).toBe(1);
  await router.navigate(to("item") as never);
  // Navigation reuses the warmed chunk; guards and loaders run only for the real navigation.
  expect(loads).toEqual(["/item/$id"]);
  expect(guarded).toEqual(["beforeLoad item", "loader item"]);
  router.disconnect();
});

it("matches the path without running navigation callbacks or component preload hooks", async () => {
  const { router, loads, componentPreload } = await setup();
  const search = vi.fn(() => ({}));
  warmRoute(router, { from: "/", to: "./item/$id", params: { id: "1" }, search });
  await vi.waitFor(() => expect(loads).toEqual(["/item/$id"]));
  expect(search).not.toHaveBeenCalled();
  expect(componentPreload).not.toHaveBeenCalled();
  router.disconnect();
});

it("bounds the queue to the newest predictions and the total to maxWarmed", async () => {
  const { router, loads } = await setup({ warmRoutes: { maxQueued: 2, maxWarmed: 3 } });
  for (const name of ["item", "other", "third"]) warmRoute(router, to(name));
  expect(router.warmer?.queued).toBe(2);
  await vi.waitFor(() => expect(loads).toEqual(["/other/$id", "/third/$id"]));
  warmRoute(router, to("fourth"));
  warmRoute(router, to("fifth"));
  await vi.waitFor(() => expect(router.warmer?.queued).toBe(0));
  await settle();
  expect(loads).toEqual(["/other/$id", "/third/$id", "/fourth/$id"]);
  expect(router.warmer?.warmed).toBe(3);
  // Past the budget, a prediction queues nothing; navigation still loads normally.
  expect(router.warmer?.warm(to("item"))).toBe(0);
  await router.navigate(to("fifth") as never);
  expect(loads.at(-1)).toBe("/fifth/$id");
  router.disconnect();
});

it("cancels waiting work in the background and stops for good on disconnect", async () => {
  const { router, loads } = await setup();
  warmRoute(router, to("item"));
  warmRoute(router, to("other"));
  reportAppState(router.windowId, "background");
  expect(router.warmer?.queued).toBe(0);
  warmRoute(router, to("third"));
  await settle();
  expect(loads).toEqual([]);
  reportAppState(router.windowId, "active");
  router.disconnect();
  warmRoute(router, to("third"));
  await settle();
  expect(loads).toEqual([]);
});

it("leaves a failed chunk for navigation to retry and gives its budget back", async () => {
  const { router, loads, failNext } = await setup({ warmRoutes: { maxWarmed: 1 } });
  failNext(true);
  warmRoute(router, to("item"));
  await vi.waitFor(() => expect(loads).toEqual(["/item/$id"]));
  await vi.waitFor(() => expect(router.warmer?.warmed).toBe(0));
  failNext(false);
  await router.navigate(to("item") as never);
  expect(loads).toEqual(["/item/$id", "/item/$id"]);
  expect(router.state.matches.at(-1)?.status).toBe("success");
  router.disconnect();
});

it("a link preload warms code even when its prediction lane is full, and warmRoutes false turns warming off", async () => {
  const { router, loads } = await setup();
  for (const id of ["1", "2", "3"]) preloadLink(router, to("other", id));
  preloadLink(router, to("item"));
  await vi.waitFor(() => expect(loads).toContain("/item/$id"));
  router.disconnect();

  const off = await setup({ warmRoutes: false });
  expect(off.router.warmer).toBeUndefined();
  warmRoute(off.router, to("item"));
  await settle();
  expect(off.loads).toEqual([]);
  off.router.disconnect();
});
