import { createRootRoute, createRoute, createRouter, redirect } from "nitro-router";
import { createOutletTree, linkSlotRouter, missingRuntimeGlobals, type OutletEntry } from "nitro-router/internal";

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
  const root = createRootRoute();
  const space = createRoute({
    getParentRoute: () => root,
    path: "s/$space",
    beforeLoad: ({ params }: { params: { space: string } }) => ({ space: params.space }),
  } as never);
  return { root, space };
}

const main = spaceLayout();
// `a/locked` always redirects, so the screen it would show must never appear.
const locked = createRoute({
  getParentRoute: () => main.space,
  path: "a/locked",
  beforeLoad: ({ params }: { params: { space: string } }) => {
    throw redirect({ to: `/s/${params.space}/a/9` } as never);
  },
} as never);
main.root.addChildren([
  main.space.addChildren([
    ...["a", "a/$id", "b", "b/$id"].map((path) => createRoute({ getParentRoute: () => main.space, path } as never)),
    locked,
  ]),
]);
export const router = createRouter({ routeTree: main.root, outlets: tree });

const slot = spaceLayout();
const player = ["player", "player/queue"].map((path) =>
  createRoute({
    getParentRoute: () => slot.space,
    path,
    loader: ({ params, context }: { params: { space: string }; context: { space: string } }) =>
      `${params.space}/${context.space}`,
  } as never),
);
slot.root.addChildren([slot.space.addChildren(player)]);
export const playerRouter = createRouter({ routeTree: slot.root, outlets: tree, slot: "player" });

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
