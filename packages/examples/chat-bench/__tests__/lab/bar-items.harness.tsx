import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { barItemsState } from "nitro-ui-navigation";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute } from "flyck";
import { renderRouter } from "@flyck/testing";

// Header bar buttons and the bottom toolbar, read back from the native bars. Taps on the items
// run on the simulator and emulator, since the harness cannot touch the screen.

function tree() {
  const root = createRootRoute();
  const home = createRoute({
    getParentRoute: () => root,
    path: "/",
    screen: {
      title: "Bars",
      headerRightItems: [
        { title: "Share", icon: "square.and.arrow.up", android: { icon: "ic_menu_share" } },
        { title: "Find", icon: "magnifyingglass", android: { icon: "ic_menu_search" } },
        { title: "Edit", icon: "pencil", android: { icon: "ic_menu_edit" } },
        { title: "Help", icon: "questionmark.circle", android: { icon: "ic_menu_help" } },
        { title: "More", icon: "ellipsis.circle", menu: [{ title: "Note 1", to: "/notes" }] },
      ],
      toolbarItems: [
        { title: "Archive", icon: "archivebox" },
        { title: "Compose", icon: "square.and.pencil" },
      ],
    },
    component: () => <Text>bars</Text>,
  });
  const plain = createRoute({ getParentRoute: () => root, path: "notes", component: () => <Text>notes</Text> });
  return root.addChildren([home, plain]);
}

describe("native bar items", () => {
  it("shows each header item as its own native button, overflowing on Android, and a bottom toolbar", async () => {
    const rendered = await renderRouter({ routeTree: tree(), initialUrl: "/" });
    await waitFor(() => expect(barItemsState().toolbarShown).toBe(true), { timeout: 5000 });
    const state = barItemsState();
    expect(state.headerRight).toEqual(["Share", "Find", "Edit", "Help", "More"]);
    expect(state.toolbar).toEqual(["Archive", "Compose"]);
    // A phone's top bar has room for fewer than five actions; the rest go into the overflow menu.
    if (Platform.OS === "android") expect(state.headerOverflow).toBeGreaterThan(0);
    expect(state.headerOverflow).toBeLessThan(5);
    rendered.expectInSync();
  });

  it("a screen without a toolbar hides it again", async () => {
    const rendered = await renderRouter({ routeTree: tree(), initialUrl: "/" });
    await waitFor(() => expect(barItemsState().toolbarShown).toBe(true), { timeout: 5000 });
    await rendered.router.navigate({ to: "/notes" } as never);
    await rendered.settle();
    await waitFor(() => expect(barItemsState().toolbarShown).toBe(false), { timeout: 3000 });
  });
});
