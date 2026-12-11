import "../../test/register";
import { act, createElement } from "react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { mountInert } from "../../test/inertRenderer";
import { reportNetwork, resetNetwork } from "../state/network";
import { RouterContext } from "./context";
import { createRouter } from "./createRouter";
import { useLoaderData } from "./hooks";
import { Matches, Outlet } from "./Matches";
import { createRootRoute, createRoute } from "./route";

const settle = () => new Promise<void>((resolve) => setTimeout(() => resolve(), 10));

/** A root layout around two leaves, counting each component's renders. */
function countingTree() {
  const renders = { root: 0, layout: 0, a: 0, b: 0 };
  const root = createRootRoute({
    component: function Root() {
      renders.root++;
      return createElement(Outlet);
    },
  });
  const layout = createRoute({
    getParentRoute: () => root,
    id: "layout",
    component: function Layout() {
      renders.layout++;
      return createElement(Outlet);
    },
  });
  const a = createRoute({
    getParentRoute: () => layout,
    path: "/",
    loader: () => "a",
    component: function A() {
      renders.a++;
      return useLoaderData({ from: "/layout/" } as never) as string;
    },
  });
  const b = createRoute({
    getParentRoute: () => layout,
    path: "b",
    component: function B() {
      renders.b++;
      return "b";
    },
  });
  return { tree: root.addChildren([layout.addChildren([a, b])]), renders };
}

let unmount: (() => Promise<void>) | undefined;
afterEach(async () => {
  await unmount?.();
  unmount = undefined;
  resetNetwork();
});

async function mount() {
  const { tree, renders } = countingTree();
  const router = createRouter({ routeTree: tree });
  await settle();
  unmount = await mountInert(createElement(RouterContext.Provider, { value: router }, createElement(Matches)));
  for (const key of Object.keys(renders) as (keyof typeof renders)[]) renders[key] = 0;
  return { router, renders };
}

describe("render counts", () => {
  it("a navigation renders the new leaf, not the layouts above it", async () => {
    const { router, renders } = await mount();
    await act(async () => {
      await router.navigate({ to: "/b" } as never);
    });
    expect(renders.b).toBeGreaterThan(0);
    // Layout routes whose own match did not change are not rendered again.
    expect(renders.root).toBe(0);
    expect(renders.layout).toBe(0);
  });

  it("a network type change that keeps the device online renders nothing", async () => {
    const { renders } = await mount();
    await act(async () => {
      reportNetwork({ isConnected: true, type: "cellular", isExpensive: true });
    });
    expect(renders).toEqual({ root: 0, layout: 0, a: 0, b: 0 });
  });

  it("a component reading its loader data still updates after invalidate", async () => {
    const { router, renders } = await mount();
    await act(async () => {
      await router.invalidate();
    });
    // Its match changed, so the leaf reading it renders; the layouts don't.
    expect(renders.a).toBeGreaterThan(0);
    expect(renders.layout).toBe(0);
    expect(renders.root).toBe(0);
  });
});
