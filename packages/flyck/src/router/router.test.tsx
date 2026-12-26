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

  it("a blocker that keeps the user inside the feed tab blocks a back that would leave the tabs", async () => {
    const root = createRootRoute();
    const home = createRoute({ getParentRoute: () => root, path: "/" });
    const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" } as never);
    const feed = createRoute({ getParentRoute: () => tabs, path: "feed" });
    const notes = createRoute({ getParentRoute: () => tabs, path: "notes" });
    const router = createRouter({ routeTree: root.addChildren([home, (tabs as any).addChildren([feed, notes])]) });
    await settle();
    await router.navigate({ to: "/feed" } as never);
    await settle();
    const stop = router.history.block({
      blockerFn: ({ nextLocation }) => !nextLocation.pathname.startsWith("/feed"),
      enableBeforeUnload: false,
    });
    router.history.back();
    await settle();
    stop();
    expect(router.state.location.pathname).toBe("/feed");
  });

  describe("letter case", () => {
    /**
     * `/` on the root stack and two tabs, each with a `compose` modal. The `feed` tab matches its
     * own segment case-sensitively; the notes `compose` modal matches its own segment that way.
     */
    function caseTree() {
      const root = createRootRoute();
      const home = createRoute({ getParentRoute: () => root, path: "/" });
      const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" } as never);
      const feed = createRoute({ getParentRoute: () => tabs, path: "feed", caseSensitive: true } as never);
      const post = createRoute({ getParentRoute: () => feed, path: "$id" } as never);
      const feedCompose = createRoute({ getParentRoute: () => feed, path: "compose", presentation: "modal" } as never);
      const notes = createRoute({ getParentRoute: () => tabs, path: "notes" } as never);
      const notesCompose = createRoute({
        getParentRoute: () => notes,
        path: "compose",
        presentation: "modal",
        caseSensitive: true,
      } as never);
      return root.addChildren([
        home,
        (tabs as any).addChildren([
          (feed as any).addChildren([post, feedCompose]),
          (notes as any).addChildren([notesCompose]),
        ]),
      ]);
    }

    const top = (router: AnyRouter) => {
      const main = (router as any).outlets.snapshot().outlets.main as { href: string; modal?: boolean }[];
      return { href: main.at(-1)!.href, modal: main.at(-1)!.modal === true };
    };

    it("a route's caseSensitive applies to the segments it adds, as the router matches them", async () => {
      const router = createRouter({ routeTree: caseTree() });
      await settle();
      // The parent matches exactly and the child ignores case: the modal shows.
      await router.navigate({ href: "/feed/COMPOSE" } as never);
      expect(router.state.matches.at(-1)!.routeId).toBe("/_tabs/feed/compose");
      expect(top(router)).toEqual({ href: "/feed/COMPOSE", modal: true });
      // The parent ignores case and the child matches exactly: the modal shows.
      await router.navigate({ href: "/NOTES/compose" } as never);
      expect(router.state.matches.at(-1)!.routeId).toBe("/_tabs/notes/compose");
      expect(top(router)).toEqual({ href: "/NOTES/compose", modal: true });
      // The case-sensitive parent doesn't match, so neither does its modal child.
      await router.navigate({ href: "/FEED/compose" } as never);
      expect(router.state.matches.at(-1)!.routeId).not.toBe("/_tabs/feed/compose");
      expect(top(router)).toEqual({ href: "/FEED/compose", modal: false });
    });

    it("a router-level caseSensitive keeps an href in other letter case out of the tab", async () => {
      const root = createRootRoute();
      const home = createRoute({ getParentRoute: () => root, path: "/" });
      const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" } as never);
      const feed = createRoute({ getParentRoute: () => tabs, path: "feed" });
      const post = createRoute({ getParentRoute: () => feed, path: "$id" });
      const tree = root.addChildren([home, (tabs as any).addChildren([(feed as any).addChildren([post])])]);
      const insensitive = createRouter({ routeTree: tree });
      await settle();
      await insensitive.navigate({ href: "/FEED/2" } as never);
      expect((insensitive as any).outlets.snapshot().outlets["/_tabs/feed"].map((entry: any) => entry.href)).toEqual([
        "/feed",
        "/FEED/2",
      ]);
      const sensitive = createRouter({ routeTree: tree, caseSensitive: true } as never);
      await settle();
      await sensitive.navigate({ href: "/FEED/2" } as never);
      expect(top(sensitive)).toEqual({ href: "/FEED/2", modal: false });
    });

    it.each([false, true])("cold-starts at /FEED inside a stack with caseSensitive=%s", async (caseSensitive) => {
      const root = createRootRoute();
      const home = createRoute({ getParentRoute: () => root, path: "/" });
      const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" } as never);
      const feed = createRoute({ getParentRoute: () => tabs, path: "feed" });
      const routeTree = root.addChildren([home, (tabs as any).addChildren([feed])]);
      const router = createRouter({ routeTree, caseSensitive, linking: { getInitialUrl: () => "/FEED" } });
      await router.launched;
      await settle();

      const { outlets } = router.outlets.snapshot();
      expect(outlets["/_tabs/feed"]!.map((entry) => entry.href)).toEqual([caseSensitive ? "/feed" : "/FEED"]);
      expect(outlets.main!.map((entry) => (entry.host ? "<tabs>" : entry.href))).toEqual(
        caseSensitive ? ["/", "/FEED"] : ["<tabs>"],
      );
      expect(router.history.location.href).toBe("/FEED");
      expect(router.history.canGoBack()).toBe(caseSensitive);
    });
  });

  it("useRouter outside the app root explains where it belongs", () => {
    function Probe() {
      useRouter();
      return null;
    }
    expect(() => renderToString(createElement(Probe))).toThrow(/inside flyck's app root/);
  });
});
