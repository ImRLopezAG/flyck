import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import { createRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { RouterContext } from "../router/context";
import { Matches } from "../router/Matches";
import { declareExtensionOptions, defineExtension } from "./define";
import { extensionRegistry } from "./registry";

it("loads, navigates and renders with no extensions", async () => {
  expect(extensionRegistry.extensions()).toEqual([]);
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/", component: () => "Home" });
  const next = createRoute({
    getParentRoute: () => root,
    path: "/next",
    loader: () => "loaded",
    component: () => "Next",
  });
  const router = createRouter({ routeTree: root.addChildren([home, next]) });
  try {
    await router.load();
    await router.navigate({ to: "/next" } as never);
    expect(router.state.matches.at(-1)?.loaderData).toBe("loaded");
    expect(
      renderToString(createElement(RouterContext.Provider, { value: router as never }, createElement(Matches))),
    ).toBe("Next");
  } finally {
    router.disconnect();
  }
});

it("rejects protecting options during construction when generated ownership is declared", () => {
  declareExtensionOptions({ name: "@flyck/auth", routeOptions: ["biometric"], rootOptions: ["auth", "biometric"] });
  declareExtensionOptions({ name: "@flyck/permissions", routeOptions: ["permissions"], rootOptions: ["permissions"] });
  const root = createRootRoute();
  expect(() => createRoute({ getParentRoute: () => root, path: "/locked", biometric: true } as never)).toThrow(
    /biometric.*flyck add auth/,
  );
  expect(() => createRoute({ getParentRoute: () => root, path: "/camera", permissions: ["camera"] } as never)).toThrow(
    /permissions.*flyck add permissions/,
  );
  expect(() => createRootRoute({ permissions: ["camera"] } as never)).toThrow(/permissions.*flyck add permissions/);
});

it("prepares root load wrappers in declared order independent of import order", async () => {
  const calls: string[] = [];
  const stops = [
    { name: "startup", prepareOrder: 20 },
    { name: "session", prepareOrder: 10 },
  ].map(({ name, prepareOrder }) =>
    defineExtension({
      name,
      prepareOrder,
      prepareRoute(options, root) {
        if (!root) return options;
        return {
          ...options,
          beforeLoad: async (args: any) => {
            calls.push(name);
            return options.beforeLoad?.(args);
          },
        };
      },
    }),
  );
  try {
    const root = createRootRoute({
      beforeLoad: () => {
        calls.push("own");
      },
    });
    await (root.options.beforeLoad as (args: any) => unknown)({});
    expect(calls).toEqual(["startup", "session", "own"]);
  } finally {
    for (const stop of stops) stop();
  }
});
