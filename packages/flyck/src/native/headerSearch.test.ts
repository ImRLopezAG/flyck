import "../../test/register";
import type { AnyRoute } from "@tanstack/router-core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { cancelHeaderSearchWrite } from "./headerSearch";
import { mergeScreenOptions } from "./screenOptions";
// i18n — begin
import { provideTestTranslator } from "../../test/translator";
// i18n — end

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 10));

function notesTree(headerSearch: object) {
  const root = createRootRoute();
  const notes = createRoute({
    getParentRoute: () => root,
    path: "/notes",
    validateSearch: (search: Record<string, unknown>) => ({
      q: search.q as string | undefined,
      in: search.in as "title" | "body" | undefined,
    }),
    screen: { title: "Notes", headerSearch },
  } as never);
  const router = createRouter({ routeTree: root.addChildren([notes]), initialHref: "/notes" });
  return { router, routes: router.routesById as Record<string, AnyRoute> };
}

const optionsAt = async (tree: ReturnType<typeof notesTree>, href: string) => {
  await tree.router.navigate({ href } as never);
  await settle();
  return mergeScreenOptions(tree.routes, "__root__", tree.router.state.matches, { router: tree.router as never });
};

const scopes = {
  param: "in",
  items: [
    { value: "title", title: "Title" },
    { value: "body", title: "Body" },
  ],
};

afterEach(() => {
  vi.useRealTimers();
});

describe("header search", () => {
  it("shows a native search bar filled from the search param", async () => {
    const tree = notesTree({ placeholder: "Search notes", param: "q", scopes, autoFocus: true });
    const options = await optionsAt(tree, "/notes?q=milk&in=body");
    expect(options.headerSearch).toEqual({
      placeholder: "Search notes",
      hideWhenScrolling: true,
      scopes: ["Title", "Body"],
      autoFocus: true,
    });
    expect(options.headerSearchText).toBe("milk");
    expect(options.headerSearchScopeIndex).toBe(1);
    expect(options).not.toHaveProperty("param");
  });

  it("an empty param shows an empty field and the first scope", async () => {
    const options = await optionsAt(notesTree({ param: "q", scopes }), "/notes");
    expect(options.headerSearchText).toBe("");
    expect(options.headerSearchScopeIndex).toBe(0);
  });

  it("typing updates ?q= once the debounce has passed, replacing the history entry", async () => {
    const tree = notesTree({ param: "q", debounceMs: 200 });
    const options = await optionsAt(tree, "/notes?q=milk");
    const length = tree.router.history.length;
    vi.useFakeTimers();
    const type = options.onHeaderSearchTextChange as (text: string) => void;
    type("e");
    type("eg");
    type("egg");
    vi.advanceTimersByTime(150);
    expect(tree.router.state.location.search).toEqual({ q: "milk" });
    vi.advanceTimersByTime(60);
    vi.useRealTimers();
    await settle();
    expect(tree.router.state.location.search).toEqual({ q: "egg" });
    expect(tree.router.history.length).toBe(length);
  });

  it("a screen that goes away before the debounce drops its pending write", async () => {
    const tree = notesTree({ param: "q", debounceMs: 200 });
    const options = await optionsAt(tree, "/notes?q=milk");
    const navigate = vi.spyOn(tree.router, "navigate");
    vi.useFakeTimers();
    (options.onHeaderSearchTextChange as (text: string) => void)("egg");
    cancelHeaderSearchWrite(tree.router.state.matches.at(-1)!.id);
    vi.advanceTimersByTime(250);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("a write that comes due after moving to another screen is dropped", async () => {
    const tree = notesTree({ param: "q", debounceMs: 50 });
    const options = await optionsAt(tree, "/notes?q=milk");
    (options.onHeaderSearchTextChange as (text: string) => void)("egg");
    await tree.router.navigate({ href: "/" } as never);
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    await settle();
    expect(tree.router.state.location.pathname).toBe("/");
  });

  it("typing on an index route writes the param, and a stale index screen still doesn't", async () => {
    const root = createRootRoute();
    const search = createRoute({ getParentRoute: () => root, path: "/search" } as never);
    const index = createRoute({
      getParentRoute: () => search,
      path: "/",
      validateSearch: (params: Record<string, unknown>) => ({ q: params.q as string | undefined }),
      screen: { title: "Search", headerSearch: { param: "q", debounceMs: 0 } },
    } as never);
    const other = createRoute({ getParentRoute: () => root, path: "/other" } as never);
    const router = createRouter({
      routeTree: root.addChildren([(search as never as AnyRoute).addChildren([index]), other]),
      initialHref: "/search",
    });
    const tree = { router, routes: router.routesById } as never as ReturnType<typeof notesTree>;
    const options = await optionsAt(tree, "/search");
    (options.onHeaderSearchTextChange as (text: string) => void)("egg");
    await settle();
    expect(router.state.location.search).toEqual({ q: "egg" });
    const stale = await optionsAt(tree, "/search");
    await router.navigate({ href: "/other" } as never);
    await settle();
    (stale.onHeaderSearchTextChange as (text: string) => void)("milk");
    await settle();
    expect(router.state.location.pathname).toBe("/other");
  });

  it("on an index route, a scope pick while typing is pending keeps both the text and the scope", async () => {
    const root = createRootRoute();
    const search = createRoute({ getParentRoute: () => root, path: "/search" } as never);
    const index = createRoute({
      getParentRoute: () => search,
      path: "/",
      validateSearch: (params: Record<string, unknown>) => ({
        q: params.q as string | undefined,
        in: params.in as "title" | "body" | undefined,
      }),
      screen: { title: "Search", headerSearch: { param: "q", scopes, debounceMs: 50 } },
    } as never);
    const router = createRouter({
      routeTree: root.addChildren([(search as never as AnyRoute).addChildren([index])]),
      initialHref: "/search",
    });
    const tree = { router, routes: router.routesById } as never as ReturnType<typeof notesTree>;
    const options = await optionsAt(tree, "/search?q=milk&in=title");
    (options.onHeaderSearchTextChange as (text: string) => void)("egg");
    (options.onHeaderSearchScopeChange as (index: number) => void)(1);
    await settle();
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    await settle();
    expect(router.state.location.search).toEqual({ q: "egg", in: "body" });
  });

  it("clearing the field drops the param", async () => {
    const tree = notesTree({ param: "q", debounceMs: 0 });
    const options = await optionsAt(tree, "/notes?q=milk");
    (options.onHeaderSearchTextChange as (text: string) => void)("");
    await settle();
    expect(tree.router.state.location.search).toEqual({});
  });

  it("picking a scope writes its value to the scope param at once", async () => {
    const tree = notesTree({ param: "q", scopes });
    const options = await optionsAt(tree, "/notes?q=milk");
    (options.onHeaderSearchScopeChange as (index: number) => void)(1);
    await settle();
    expect(tree.router.state.location.search).toEqual({ q: "milk", in: "body" });
  });

  // i18n — begin
  it("a placeholder function translates with the app's locale", async () => {
    const i18n = provideTestTranslator({ es: { "Search notes": "Buscar notas" } }, "es");
    const placeholder = ({ t }: { t: (message: string) => string }) => t("Search notes");
    const options = await optionsAt(notesTree({ param: "q", placeholder }), "/notes");
    expect((options.headerSearch as { placeholder: string }).placeholder).toBe("Buscar notas");
    i18n.remove();
  });
  // i18n — end
});
