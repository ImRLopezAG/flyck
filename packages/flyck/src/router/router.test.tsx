import "../../test/register";
import { notFound, type AnyRouter } from "@tanstack/router-core";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { renderedTaps } from "../../test/stubs/nitro-ui-renderer";
import { RouterContext } from "./context";
import { createRouter } from "./createRouter";
import { useParams, useRouter } from "./hooks";
import { Link } from "./Link";
import { Matches } from "./Matches";
import { createRootRoute, createRoute } from "./route";

const settle = () => new Promise<void>((resolve) => setTimeout(() => resolve(), 10));

function render(router: AnyRouter, children: ReactNode = createElement(Matches)) {
  return renderToString(createElement(RouterContext.Provider, { value: router }, children));
}

function notesTree(options: { notFoundComponent?: () => ReactNode } = {}) {
  const root = createRootRoute();
  const index = createRoute({ getParentRoute: () => root, path: "/", component: () => "home" });
  const note = createRoute({
    getParentRoute: () => root,
    path: "notes/$id",
    loader: ({ params }) => {
      if (params.id === "missing") throw notFound();
      return params.id;
    },
    component: function Note() {
      const { id } = useParams({ from: "/notes/$id" } as never) as { id: string };
      return `note ${id}`;
    },
    ...options,
  });
  const search = createRoute({
    getParentRoute: () => root,
    path: "search",
    validateSearch: (input: Record<string, unknown>) => {
      if (typeof input.q !== "string") throw new Error("q must be text");
      return { q: input.q };
    },
    errorComponent: ({ error }) => `bad search: ${(error as Error).message}`,
    component: () => "results",
  });
  return root.addChildren([index, note, search]);
}

describe("createRouter", () => {
  it("navigates a two-route tree and updates the location", async () => {
    const router = createRouter({ routeTree: notesTree() });
    await settle();
    expect(router.state.location.pathname).toBe("/");
    await router.navigate({ to: "/notes/$id", params: { id: "7" } } as never);
    expect(router.state.location.pathname).toBe("/notes/7");
  });

  it("runs as a client and never reads window", () => {
    const router = createRouter({ routeTree: notesTree() });
    expect(router.isServer).toBe(false);
    expect("window" in globalThis).toBe(false);
  });

  it("useParams in a $id route returns the parsed param", async () => {
    const router = createRouter({ routeTree: notesTree() });
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    expect(render(router)).toContain("note 42");
  });

  it("an invalid search routes to the route's errorComponent", async () => {
    const router = createRouter({ routeTree: notesTree() });
    await router.navigate({ to: "/search", search: { q: 3 } as never } as never);
    expect(render(router)).toContain("bad search: q must be text");
  });

  it("notFound() without a notFoundComponent renders the built-in not-found screen", async () => {
    const router = createRouter({ routeTree: notesTree() });
    await router.navigate({ to: "/notes/$id", params: { id: "missing" } } as never);
    expect(render(router)).toContain("Not found");
  });

  it("a router-level defaultNotFoundComponent replaces the built-in one", async () => {
    const router = createRouter({ routeTree: notesTree(), defaultNotFoundComponent: () => "custom missing" });
    await router.navigate({ to: "/notes/$id", params: { id: "missing" } } as never);
    expect(render(router)).toContain("custom missing");
  });

  it("a screen below the route that handles notFound() renders that route's not-found screen", async () => {
    const root = createRootRoute({ notFoundComponent: () => "root missing" });
    const missing = createRoute({
      getParentRoute: () => root,
      path: "missing",
      loader: () => {
        throw notFound();
      },
    });
    const router = createRouter({ routeTree: root.addChildren([missing]) });
    await router.navigate({ to: "/missing" } as never);
    expect(render(router, createElement(Matches, { matches: router.state.matches, depth: 1 }))).toContain(
      "root missing",
    );
  });

  it("Link navigates when pressed", async () => {
    const router = createRouter({ routeTree: notesTree() });
    await settle();
    renderedTaps.length = 0;
    render(router, createElement(Link, { to: "/notes/$id", params: { id: "5" } } as never));
    renderedTaps.at(-1)!.onTap!();
    await settle();
    expect(router.state.location.pathname).toBe("/notes/5");
  });

  it("useRouter outside the app root explains where it belongs", () => {
    function Probe() {
      useRouter();
      return null;
    }
    expect(() => renderToString(createElement(Probe))).toThrow(/inside flyck's app root/);
  });
});
