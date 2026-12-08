import "@flyck/devtools/register";
import "@flyck/ui/register";
import { QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { tabBarsState } from "nitro-ui-navigation";
import { isNotFound } from "flyck";
import { appSlots, renderRouter, withTheme } from "@flyck/testing";
import { session } from "../src/auth";
import { routeTree } from "../src/routeTree.gen";
import theme from "../src/theme";

// The app's key flows, run against its real route tree: after every step the router location,
// the outlet stacks and the native screens must agree.

const linking = { prefixes: ["kitchensink://"] };

// The app entry registers src/theme.ts; screen options such as the settings tint read it.
withTheme(theme);

async function launch(initialUrl: string, signedIn = true) {
  session.user = signedIn ? { name: "Ada" } : null;
  const app = await renderRouter({
    routeTree,
    initialUrl,
    context: { queryClient: new QueryClient() },
    navigationFixes: true,
    linking,
    slots: appSlots,
  });
  await app.settle();
  return app;
}

const at = (app: Awaited<ReturnType<typeof launch>>) => app.router.state.location.pathname;
const stack = (app: Awaited<ReturnType<typeof launch>>, outlet: string) =>
  app.router.outlets.snapshot().outlets[outlet]?.map((entry) => entry.href) ?? [];

const NOTES = "/_authed/_tabs/notes";
/** The root stack's outlet, which holds the tabs screen while signed in. */
const ROOT = "main";
const pathOf = (href: string) => href.split("?")[0];

describe("kitchen-sink flows", () => {
  it("push with a loader: the note opens over the list, which stays mounted", async () => {
    const app = await launch("/notes");
    await app.router.navigate({ to: "/notes/$id", params: { id: "42" } });
    await app.settle();
    expect(at(app)).toBe("/notes/42");
    expect(stack(app, NOTES)).toEqual(["/notes", "/notes/42"]);
    app.expectInSync();
  });

  it("a slow loader still ends on the note, in sync", async () => {
    const app = await launch("/notes");
    await app.router.navigate({ to: "/notes/$id", params: { id: "7" } });
    await app.settle({ timeout: 5000 });
    expect(at(app)).toBe("/notes/7");
    app.expectInSync();
  });

  it("the notes list asks for a large title, and the note pushed over it does not", async () => {
    const app = await launch("/notes");
    await app.router.navigate({ to: "/notes/$id", params: { id: "42" } });
    await app.settle();
    const routes = app.router.routesById as Record<string, { options: { screen?: unknown } }>;
    expect((routes[`${NOTES}/`]!.options.screen as { headerLargeTitle?: boolean }).headerLargeTitle).toBe(true);
    const note = routes[`${NOTES}/$id`]!.options.screen;
    expect(typeof note === "object" && note !== null && "headerLargeTitle" in note).toBe(false);
    app.expectInSync();
  });

  it("swipe back returns to the list and agrees with native", async () => {
    const app = await launch("/notes/42");
    await app.swipeBack();
    expect(at(app)).toBe("/notes");
    expect(stack(app, NOTES)).toEqual(["/notes"]);
    app.expectInSync();
  });

  it("system back at a nested stack pops one screen", async () => {
    const app = await launch("/notes/1");
    await app.router.navigate({ to: "/notes/$id", params: { id: "42" } });
    await app.settle();
    await app.nativeBack();
    expect(at(app)).toBe("/notes/1");
    expect(stack(app, NOTES)).toEqual(["/notes", "/notes/1"]);
    app.expectInSync();
  });

  it("a deep link while signed out shows login first, then the note after signing in", async () => {
    const app = await launch("/login", false);
    expect(await app.openUrl("kitchensink://notes/42")).toBe(true);
    expect(at(app)).toBe("/login");
    // Login is the only screen on the root stack: the tabs screen, and with it the notes stack, is
    // not mounted. A tab's outlet always keeps its root entry, ready for when the tabs come back.
    const root = app.router.outlets.snapshot().outlets[ROOT]!;
    expect(root.map((entry) => pathOf(entry.href))).toEqual(["/login"]);
    expect(root.some((entry) => entry.host === true)).toBe(false);
    app.expectInSync();

    session.user = { name: "Ada" };
    const from = (app.router.state.location.search as { from?: string }).from;
    expect(from).toBe("/notes/42");
    app.router.history.replace(from!);
    await app.settle();
    expect(at(app)).toBe("/notes/42");
    // Signing in replaced login, so only the tabs screen is left on the root stack.
    const signedIn = app.router.outlets.snapshot().outlets[ROOT]!;
    expect(signedIn.map((entry) => (entry.host === true ? "tabs" : entry.href))).toEqual(["tabs"]);
    app.expectInSync();
  });

  it("signing out resets to login, and back reaches no protected screen", async () => {
    const app = await launch("/settings");
    await app.switchTab(NOTES);
    await app.router.navigate({ to: "/notes/$id", params: { id: "42" } });
    await app.settle();
    session.user = null;
    await app.router.invalidate();
    await app.settle();
    expect(at(app)).toBe("/login");
    // Login is the only screen left, so system back has nothing to pop: no navigator handles it.
    const before = app.nativeState();
    app.dispatchNative({ type: "GO_BACK" });
    await app.settle();
    expect(app.nativeState()).toBe(before);
    expect(at(app)).toBe("/login");
    app.expectInSync();
  });

  it("navigating the player slot leaves the main screen alone, and back pops the slot only", async () => {
    const app = await launch("/notes/42");
    const player = app.router.slots.player!.router;
    await app.router.navigate({ to: "/queue", slot: "player" } as never);
    await app.settle();
    expect(player.state.location.pathname).toBe("/queue");
    expect(at(app)).toBe("/notes/42");
    player.history.back();
    await app.settle();
    expect(player.state.location.pathname).not.toBe("/queue");
    expect(at(app)).toBe("/notes/42");
    app.expectInSync();
  });

  it("the compose modal opens over the tabs and closes with system back", async () => {
    const app = await launch("/notes");
    await app.router.navigate({ to: "/notes/new" });
    await app.settle();
    expect(at(app)).toBe("/notes/new");
    await app.nativeBack();
    expect(at(app)).toBe("/notes");
    app.expectInSync();
  });

  it("the sheet opens with detents and closes when swiped down", async () => {
    const app = await launch("/explore");
    await app.router.navigate({ to: "/explore/sheet" });
    await app.settle();
    expect(at(app)).toBe("/explore/sheet");
    await app.dismissSheet();
    expect(at(app)).toBe("/explore");
    app.expectInSync();
  });

  it("the iOS-only route shows its screen on iOS and the not-found screen on Android", async () => {
    const app = await launch("/notes");
    // Record which component renders. Android's bundle still has the route, for typed links,
    // but it throws notFound() before loading, so __root's not-found screen renders.
    const rendered: string[] = [];
    const routes = app.router.routesById as Record<
      string,
      { options: { component?: unknown; notFoundComponent?: unknown } }
    >;
    const record = (route: (typeof routes)[string], key: "component" | "notFoundComponent", name: string) => {
      const Original = route.options[key] as ((props: object) => ReactNode) | undefined;
      if (Original === undefined) return;
      route.options[key] = (props: object) => {
        rendered.push(name);
        return <Original {...props} />;
      };
    };
    record(routes["/ios-only"]!, "component", "ios-only screen");
    record(routes["__root__"]!, "notFoundComponent", "not found");
    await app.router.navigate({ to: "/ios-only" });
    await app.settle();
    expect(at(app)).toBe("/ios-only");
    const matchOf = (routeId: string) => app.router.state.matches.find((candidate) => candidate.routeId === routeId);
    if (Platform.OS === "ios") {
      expect(matchOf("/ios-only")?.status).toBe("success");
    } else {
      // The not-found goes to the nearest route with a not-found screen, here __root__, which
      // carries the error; the routes below it never run, so their matches stay unloaded.
      expect(isNotFound(matchOf("__root__")?.error)).toBe(true);
    }
    await waitFor(() => expect(rendered).toContain(Platform.OS === "ios" ? "ios-only screen" : "not found"));
    expect(rendered).not.toContain(Platform.OS === "ios" ? "not found" : "ios-only screen");
    app.expectInSync();
  });
  describe("the player above the tab bar", () => {
    /** Waits for the tab bar and the player to both show, then returns where they sit. */
    const shown = async () => {
      await waitFor(() => expect(tabBarsState()).toMatchObject({ tabBarShown: true, accessoryShown: true }), {
        timeout: 5000,
      });
      return tabBarsState();
    };

    it("the tab bar sits at the bottom and the player directly above it", async () => {
      const app = await launch("/notes");
      const bars = await shown();
      // The bar ends near the window's bottom edge; iOS 26 floats it a little above the home indicator.
      expect(bars.tabBarBottom).toBeGreaterThan(bars.windowHeight - 48);
      expect(bars.accessoryBottom).toBeLessThanOrEqual(bars.tabBarTop + 1);
      expect(bars.tabBarTop - bars.accessoryBottom).toBeLessThan(24);
      expect(bars.accessoryBottom - bars.accessoryTop).toBeGreaterThan(30);
      app.expectInSync();
    });

    it("player navigation changes only the player, and switching tabs keeps its screen", async () => {
      const app = await launch("/notes");
      await shown();
      const player = app.router.slots.player!.router;
      await app.router.navigate({ to: "/queue", slot: "player" } as never);
      await app.settle();
      expect(player.state.location.pathname).toBe("/queue");
      expect(at(app)).toBe("/notes");
      await app.router.navigate({ to: "/explore" });
      await app.settle();
      expect(at(app)).toBe("/explore");
      expect(player.state.location.pathname).toBe("/queue");
      await shown();
      app.expectInSync();
    });

    it("a note hides the tab bar and the player with it, and back shows both again", async () => {
      const app = await launch("/notes");
      await shown();
      await app.router.navigate({ to: "/notes/$id", params: { id: "42" } });
      await app.settle();
      await waitFor(() => expect(tabBarsState()).toMatchObject({ tabBarShown: false, accessoryShown: false }), {
        timeout: 5000,
      });
      app.router.history.back();
      await app.settle();
      await shown();
      app.expectInSync();
    });

    it("the signed-out login screen shows no tab bar and no player", async () => {
      const app = await launch("/notes", false);
      expect(at(app)).toBe("/login");
      await waitFor(() => expect(tabBarsState()).toMatchObject({ tabBarShown: false, accessoryShown: false }), {
        timeout: 5000,
      });
      app.expectInSync();
    });
  });
});
