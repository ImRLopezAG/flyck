import type { AnyRoute, AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { RouterContext } from "../router/context";
import { createRouter, type AnyNitroRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import type { OutletEntry } from "../history/outletHistory";
import { mergeScreenOptions, screenOptions } from "./screenOptions";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 10));

function notesTree() {
  const screen = vi.fn(({ params, loaderData }: { params: { id: string }; loaderData?: { title: string } }) => ({
    title: loaderData?.title ?? `Note ${params.id}`,
  }));
  const root = createRootRoute({ screenOptions: { headerTintColor: "orange", title: "Default" } } as never);
  const notes = createRoute({ getParentRoute: () => root, path: "notes", screen: { title: "Notes" } } as never);
  const note = createRoute({
    getParentRoute: () => root,
    path: "notes/$id",
    loader: ({ params }: { params: { id: string } }) => ({ title: `Loaded ${params.id}` }),
    screen,
    component: function Note() {
      const id = note.useParams({ select: (params: { id: string }) => params.id } as never) as unknown as string;
      note.useScreenOptions({ headerRight: () => `right of ${id}` } as never);
      return `note ${id}`;
    },
  } as never);
  const router = createRouter({ routeTree: root.addChildren([notes, note]), initialHref: "/notes" });
  return { router, screen, routes: router.routesById as Record<string, AnyRoute> };
}

const render = (router: AnyRouter, node: ReactNode) =>
  renderToString(createElement(RouterContext.Provider, { value: router }, node));

describe("screen options", () => {
  it("merge layout screenOptions under the route's screen, in React Navigation's names", async () => {
    const { router, routes } = notesTree();
    await settle();
    const options = mergeScreenOptions(routes, "__root__", router.state.matches);
    expect(options).toEqual({ headerTintColor: "orange", title: "Notes" });
  });

  it("a screen function receives the parsed params and the loader data", async () => {
    const { router, routes, screen } = notesTree();
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    const options = mergeScreenOptions(routes, "__root__", router.state.matches);
    expect(screen).toHaveBeenLastCalledWith({ params: { id: "42" }, loaderData: { title: "Loaded 42" } });
    expect(options.title).toBe("Loaded 42");
  });

  it("a screen function without loader data yet still gets the params", async () => {
    const { router, routes } = notesTree();
    await router.navigate({ to: "/notes/$id", params: { id: "7" } } as never);
    const pending = router.state.matches.map((match) =>
      match.routeId === "/notes/$id" ? { ...match, loaderData: undefined } : match,
    ) as AnyRouteMatch[];
    expect(mergeScreenOptions(routes, "__root__", pending).title).toBe("Note 7");
  });

  it("a redirect-presented card route opens as a modal", async () => {
    const { router, routes } = notesTree();
    await settle();
    expect(mergeScreenOptions(routes, "__root__", router.state.matches, { modal: true }).presentation).toBe("modal");
  });

  it("a component option renders in its screen's match context, not the router's current one", async () => {
    const { router, routes } = notesTree();
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    const matches = router.state.matches;
    const headerTitle = () =>
      createElement(function Title() {
        return `title of ${(routes["/notes/$id"] as unknown as { useParams(): { id: string } }).useParams().id}`;
      });
    const route = routes["/notes/$id"]!.options as { screen?: unknown };
    route.screen = { headerTitle };
    const options = mergeScreenOptions(routes, "__root__", matches);
    // The router moves on, as when another screen is pushed over this one.
    await router.navigate({ to: "/notes/$id", params: { id: "7" } } as never);
    const html = render(router, (options.headerTitle as (props: object) => ReactNode)({}));
    expect(html).toBe("title of 42");
  });

  it("the router's defaultScreenOptions apply beneath the layout's screenOptions and the route's screen", async () => {
    const root = createRootRoute({ screenOptions: { statusBarStyle: "dark" } } as never);
    const video = createRoute({
      getParentRoute: () => root,
      path: "video",
      screen: { orientation: "landscape" },
    } as never);
    const router = createRouter({
      routeTree: root.addChildren([video]),
      initialHref: "/video",
      defaultScreenOptions: { orientation: "portrait", statusBarStyle: "light", statusBarHidden: false },
    });
    await settle();
    const entry = { matches: router.state.matches } as unknown as OutletEntry;
    expect(screenOptions(router as unknown as AnyNitroRouter, "main", "__root__", entry)).toEqual({
      orientation: "landscape",
      statusBarStyle: "dark",
      statusBarHidden: false,
    });
  });
});
