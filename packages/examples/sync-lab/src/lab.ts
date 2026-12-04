import {
  connectRouter,
  createOutletTree,
  createRouterCore,
  linkSlotRouter,
  missingRuntimeGlobals,
  type OutletEntry,
} from "nitro-router";
// After nitro-router, which defines the symbols router-core needs when it loads.
import { BaseRootRoute, BaseRoute, redirect } from "@tanstack/router-core";

// A hand-written route tree: a `$space` layout whose middleware puts the space in the
// context, two tabs that are each a list and a detail, and a `player` slot under the same layout.

export const tabs = ["a", "b"] as const;
export const missingGlobals = missingRuntimeGlobals();

export const tree = createOutletTree({
  tabs: tabs.map((id) => ({ id, root: `/s/demo/${id}` })),
  slots: [{ id: "player", root: "/s/demo/player" }],
  resolve(href) {
    const [, , space, tab, id] = href.split(/[?#]/)[0]!.split("/");
    return { outlet: tab!, ancestors: id === undefined ? [] : [`/s/${space}/${tab}`] };
  },
});

function spaceLayout() {
  const root = new BaseRootRoute({});
  const space = new BaseRoute({
    getParentRoute: () => root,
    path: "s/$space",
    beforeLoad: ({ params }: { params: { space: string } }) => ({ space: params.space }),
  } as never);
  return { root, space };
}

const main = spaceLayout();
// `a/locked` always redirects, so the screen it would show must never appear.
const locked = new BaseRoute({
  getParentRoute: () => main.space,
  path: "a/locked",
  beforeLoad: ({ params }: { params: { space: string } }) => {
    throw redirect({ to: `/s/${params.space}/a/9` } as never);
  },
} as never);
main.root.addChildren([
  main.space.addChildren([
    ...["a", "a/$id", "b", "b/$id"].map((path) => new BaseRoute({ getParentRoute: () => main.space, path } as never)),
    locked,
  ]),
]);
export const router = createRouterCore({ routeTree: main.root, history: tree.history() });

const slot = spaceLayout();
const player = ["player", "player/queue"].map(
  (path) =>
    new BaseRoute({
      getParentRoute: () => slot.space,
      path,
      loader: ({ params, context }: { params: { space: string }; context: { space: string } }) =>
        `${params.space}/${context.space}`,
    } as never),
);
slot.root.addChildren([slot.space.addChildren(player)]);
export const playerRouter = createRouterCore({ routeTree: slot.root, history: tree.history({ slot: "player" }) });

connectRouter(router, tree);
connectRouter(playerRouter, tree);
linkSlotRouter(router, playerRouter);

export function findEntry(nativeKey: string | undefined): OutletEntry | undefined {
  if (nativeKey === undefined) return undefined;
  for (const stack of Object.values(tree.snapshot().outlets)) {
    for (const candidate of stack) {
      if (candidate.nativeKey === nativeKey) return candidate;
      // A pending replace keeps the screen it replaces until it commits.
      if (candidate.replacing?.nativeKey === nativeKey) return candidate.replacing;
    }
  }
  return undefined;
}

export const navigate = (to: string, replace = false) => void router.navigate({ to, replace } as never);
