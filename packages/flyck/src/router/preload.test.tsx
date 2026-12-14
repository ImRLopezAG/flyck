import "../../test/register";
import { QueryClient } from "@tanstack/query-core";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { renderedPresses, renderedTaps } from "../../test/stubs/nitro-ui-renderer";
import { RouterContext } from "./context";
import { createRouter } from "./createRouter";
import { Link } from "./Link";
import { createRootRoute, createRoute } from "./route";

const settle = (ms = 10) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function notesApp(options: { staleTime?: number } = {}) {
  const loader = vi.fn(async ({ params }: { params: { id: string } }) => `note ${params.id}`);
  const root = createRootRoute();
  const notes = createRoute({ getParentRoute: () => root, path: "notes" });
  const note = createRoute({
    getParentRoute: () => root,
    path: "notes/$id",
    loader,
    ...(options.staleTime === undefined ? {} : { staleTime: options.staleTime }),
  } as never);
  const router = createRouter({ routeTree: root.addChildren([notes, note]), initialHref: "/notes" });
  return { router, loader, note };
}

describe("preload", () => {
  it("press-in on an intent-preload Link starts the loader before release", async () => {
    const { router, loader } = notesApp();
    await settle();
    renderedTaps.length = 0;
    renderedPresses.length = 0;
    renderToString(
      createElement(
        RouterContext.Provider,
        { value: router },
        createElement(Link, { to: "/notes/$id", params: { id: "7" }, preload: "intent" } as never),
      ),
    );
    // Touching down declines the press, so the tap and any scrolling parent keep the touch.
    expect(renderedPresses.at(-1)!.gestureRecognizerShouldBegin!()).toBe(false);
    await settle();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(router.state.location.pathname).toBe("/notes");

    renderedTaps.at(-1)!.onTap!();
    await settle();
    expect(router.state.location.pathname).toBe("/notes/7");
    expect(router.state.matches.at(-1)!.loaderData).toBe("note 7");
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("press-in without intent preload warms the screen but skips its loader", async () => {
    const { router, loader, note } = notesApp();
    const lazy = vi.fn(async () => ({ options: { id: "/notes/$id", component: () => null } }));
    note.lazy(lazy as never);
    await settle();
    renderedPresses.length = 0;
    renderToString(
      createElement(
        RouterContext.Provider,
        { value: router },
        createElement(Link, { to: "/notes/$id", params: { id: "7" } } as never),
      ),
    );
    renderedPresses.at(-1)!.gestureRecognizerShouldBegin!();
    await vi.waitFor(() => expect(lazy).toHaveBeenCalledTimes(1));
    expect(loader).not.toHaveBeenCalled();
  });

  it("going back to a screen within its staleTime does not call its loader again", async () => {
    const { router, loader } = notesApp({ staleTime: 60_000 });
    await settle();
    await router.navigate({ to: "/notes/$id", params: { id: "1" } } as never);
    await router.navigate({ to: "/notes/$id", params: { id: "2" } } as never);
    expect(loader).toHaveBeenCalledTimes(2);
    router.history.back();
    await settle();
    expect(router.state.location.pathname).toBe("/notes/1");
    expect(router.state.matches.at(-1)!.loaderData).toBe("note 1");
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("ensureQueryData with a query client in router context returns cached data on the second visit", async () => {
    const fetchNote = vi.fn(async (id: string) => ({ id, title: `Note ${id}` }));
    const queryClient = new QueryClient();
    const root = createRootRoute();
    const notes = createRoute({ getParentRoute: () => root, path: "notes" });
    const note = createRoute({
      getParentRoute: () => root,
      path: "notes/$id",
      loader: ({ context, params }: { context: { queryClient: QueryClient }; params: { id: string } }) =>
        context.queryClient.ensureQueryData({
          queryKey: ["note", params.id],
          queryFn: () => fetchNote(params.id),
        }),
    } as never);
    const router = createRouter({
      routeTree: root.addChildren([notes, note]),
      initialHref: "/notes",
      context: { queryClient },
    } as never);
    await settle();
    await router.navigate({ to: "/notes/$id", params: { id: "3" } } as never);
    router.history.back();
    await settle();
    await router.navigate({ to: "/notes/$id", params: { id: "3" } } as never);
    expect(router.state.matches.at(-1)!.loaderData).toEqual({ id: "3", title: "Note 3" });
    expect(fetchNote).toHaveBeenCalledTimes(1);
  });
});
