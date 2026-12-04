import { BaseRootRoute, BaseRoute } from "@tanstack/router-core";
import { describe, expect, it, vi } from "vite-plus/test";
import { createOutletTree } from "../history/outletHistory";
import { connectRouter, createRouterCore, linkSlotRouter } from "./runtime";

function createTree() {
  return createOutletTree({
    tabs: [
      { id: "a", root: "/s/demo/a" },
      { id: "b", root: "/s/demo/b" },
    ],
    slots: [{ id: "player", root: "/s/demo/player" }],
    resolve(href) {
      const [, , space, tab, id] = href.split("/");
      return { outlet: tab!, ancestors: id === undefined ? [] : [`/s/${space}/${tab}`] };
    },
  });
}

/** The layout every route sits under: its middleware adds the space to the context. */
function spaceLayout() {
  const root = new BaseRootRoute({});
  const space = new BaseRoute({
    getParentRoute: () => root,
    path: "s/$space",
    beforeLoad: ({ params }: { params: { space: string } }) => ({ space: params.space }),
  } as never);
  return { root, space };
}

function setup() {
  const tree = createTree();
  const main = spaceLayout();
  const tabRoutes = ["a", "a/$id", "b", "b/$id"].map(
    (path) => new BaseRoute({ getParentRoute: () => main.space, path } as never),
  );
  main.root.addChildren([main.space.addChildren(tabRoutes)]);
  const router = createRouterCore({ routeTree: main.root, history: tree.history() });

  const slot = spaceLayout();
  const playerLoader = vi.fn(({ params, context }: { params: { space: string }; context: { space: string } }) => ({
    param: params.space,
    context: context.space,
  }));
  const player = new BaseRoute({ getParentRoute: () => slot.space, path: "player", loader: playerLoader } as never);
  slot.root.addChildren([slot.space.addChildren([player])]);
  const slotRouter = createRouterCore({ routeTree: slot.root, history: tree.history({ slot: "player" }) });
  return { tree, router, slotRouter, playerLoader };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

describe("router runtime", () => {
  it("runs in client mode, so navigate commits to the outlet tree", async () => {
    const { tree, router } = setup();
    connectRouter(router, tree);
    await settle();
    expect(router.isServer).toBe(false);
    await router.navigate({ to: "/s/$space/a/$id", params: { space: "demo", id: "1" } } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/s/demo/a/1");
    const entry = tree.snapshot().outlets.a!.at(-1)!;
    expect(entry.status).toBe("committed");
    expect((entry.matches!.at(-1) as { routeId: string }).routeId).toBe("/s/$space/a/$id");
  });

  it("a slot loader reads the parent's path param and context, and follows the parent", async () => {
    const { tree, router, slotRouter, playerLoader } = setup();
    connectRouter(router, tree);
    connectRouter(slotRouter, tree);
    linkSlotRouter(router, slotRouter);
    await settle();
    expect(slotRouter.state.matches.at(-1)?.loaderData).toEqual({ param: "demo", context: "demo" });

    await router.navigate({ to: "/s/$space/a", params: { space: "other" } } as never);
    await settle();
    expect(slotRouter.state.location.pathname).toBe("/s/other/player");
    expect(slotRouter.state.matches.at(-1)?.loaderData).toEqual({ param: "other", context: "other" });
    expect(router.state.location.pathname).toBe("/s/other/a");

    const calls = playerLoader.mock.calls.length;
    await router.invalidate();
    await settle();
    expect(playerLoader.mock.calls.length).toBeGreaterThan(calls);
  });

  it("a slot follows the parent back when the parent reverts before the slot's load settles", async () => {
    const { tree, router, slotRouter, playerLoader } = setup();
    let release: () => void = () => {};
    playerLoader.mockImplementation(({ params, context }) => {
      const data = { param: params.space, context: context.space };
      if (params.space !== "other") return data;
      return new Promise((resolve) => (release = () => resolve(data))) as never;
    });
    connectRouter(router, tree);
    connectRouter(slotRouter, tree);
    linkSlotRouter(router, slotRouter);
    await settle();
    await router.navigate({ to: "/s/$space/a", params: { space: "other" } } as never);
    await settle();
    await router.navigate({ to: "/s/$space/a", params: { space: "demo" } } as never);
    await settle();
    release();
    await settle();
    expect(slotRouter.state.location.pathname).toBe("/s/demo/player");
    expect(slotRouter.state.matches.at(-1)?.loaderData).toEqual({ param: "demo", context: "demo" });
  });

  it("navigating the slot leaves the main location untouched", async () => {
    const { tree, router, slotRouter } = setup();
    connectRouter(router, tree);
    connectRouter(slotRouter, tree);
    await settle();
    slotRouter.history.push("/s/demo/player");
    await settle();
    expect(router.state.location.pathname).toBe("/s/demo/a");
  });
});
