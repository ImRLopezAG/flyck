import "../../test/register";
import type { AnyRoute } from "@tanstack/router-core";
import { Platform } from "nitro-ui-core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import type { Theme } from "../theme/defineTheme";
import { inMatchScope, mergeScreenOptions, themeScreenOptions } from "./screenOptions";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 10));

const theme = {
  colors: {
    primary: "#0a84ff",
    card: "#ffffff",
    text: "#000000",
    background: "#f2f2f7",
    border: "#ccc",
    notification: "red",
  },
  tokens: {},
  colorScheme: "light",
} as unknown as Theme;

afterEach(() => {
  Platform.OS = "ios";
});

function tree(presentation: string, screen: object = {}) {
  const root = createRootRoute({} as never);
  const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const shown = createRoute({
    getParentRoute: () => root,
    path: "shown",
    presentation,
    screen,
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([home, shown]),
    initialHref: "/shown",
  });
  return { router, routes: router.routesById as Record<string, AnyRoute> };
}

describe("native bars", () => {
  it("a theme keeps the system's bar surface and title colour on iOS, so bars stay translucent", () => {
    Platform.OS = "ios";
    expect(themeScreenOptions(theme)).toEqual({
      headerTintColor: "#0a84ff",
      contentBackgroundColor: "#f2f2f7",
      tabBarActiveTintColor: "#0a84ff",
    });
  });

  it("a theme leaves Android's top bar to Material, which lifts it on scroll", () => {
    Platform.OS = "android";
    const options = themeScreenOptions(theme);
    expect(options.headerBackgroundColor).toBeUndefined();
    expect(options.headerTitleColor).toBeUndefined();
    expect(options.headerTintColor).toBe("#0a84ff");
  });

  it("a fullScreen route presents as fullScreen", async () => {
    const { router, routes } = tree("fullScreen");
    await settle();
    const options = mergeScreenOptions(routes, "__root__", router.state.matches, { theme });
    expect(options.presentation).toBe("fullScreen");
  });

  it("a plain modal sets no sheet heights, so Android opens it full screen", async () => {
    const { router, routes } = tree("modal");
    await settle();
    const options = mergeScreenOptions(routes, "__root__", router.state.matches, { theme });
    expect(options.presentation).toBe("modal");
    expect(options.sheetAllowedDetents).toBeUndefined();
  });

  it("an iOS sheet drops the theme's opaque background, so it shows as glass", async () => {
    Platform.OS = "ios";
    const { router, routes } = tree("sheet");
    await settle();
    const options = mergeScreenOptions(routes, "__root__", router.state.matches, { theme });
    expect(options.sheetAllowedDetents).toEqual([0.5, 1]);
    expect(options.contentBackgroundColor).toBeUndefined();
  });

  it("an iOS modal drops the theme's background, so its page sheet is the elevated surface", async () => {
    Platform.OS = "ios";
    const { router, routes } = tree("modal");
    await settle();
    const options = mergeScreenOptions(routes, "__root__", router.state.matches, { theme });
    expect(options.contentBackgroundColor).toBeUndefined();
  });

  it("an iOS sheet keeps a background its route sets", async () => {
    Platform.OS = "ios";
    const { router, routes } = tree("sheet", { contentBackgroundColor: "#123456" });
    await settle();
    const options = mergeScreenOptions(routes, "__root__", router.state.matches, { theme });
    expect(options.contentBackgroundColor).toBe("#123456");
  });

  it("an Android sheet drops the theme's background, so its own surface shows", async () => {
    Platform.OS = "android";
    const { router, routes } = tree("sheet");
    await settle();
    const options = mergeScreenOptions(routes, "__root__", router.state.matches, { theme });
    expect(options.contentBackgroundColor).toBeUndefined();
  });

  it("headerLeftItems become leading native buttons with style and group, and their presses run", async () => {
    const { router } = tree("fullScreen");
    await settle();
    const scope = { matches: router.state.matches, routeId: router.state.matches.at(-1)?.routeId };
    const close = vi.fn();
    const save = vi.fn();
    const options = inMatchScope(
      {
        headerLeftItems: [{ title: "Close", onPress: close }],
        headerRightItems: [{ title: "Save", style: "prominent", group: "edit", onPress: save }],
      } as never,
      scope,
      router,
    );
    expect(options.headerLeftItems).toBeUndefined();
    expect(options.headerLeftBarItems).toEqual([{ title: "Close" }]);
    expect(options.headerRightBarItems).toEqual([{ title: "Save", style: "prominent", group: "edit" }]);
    const press = options.onBarItemPress as (placement: string, index: number, menuIndex: number) => void;
    press("headerLeft", 0, -1);
    press("header", 0, -1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("a platform's own style wins over the shared one", async () => {
    Platform.OS = "android";
    const { router } = tree("card");
    await settle();
    const scope = { matches: router.state.matches, routeId: router.state.matches.at(-1)?.routeId };
    const options = inMatchScope(
      {
        headerRightItems: [{ title: "Send", icon: "send", android: { style: "prominent" } }],
      } as never,
      scope,
      router,
    );
    expect(options.headerRightBarItems).toEqual([{ title: "Send", icon: "send", style: "prominent" }]);
  });
});
