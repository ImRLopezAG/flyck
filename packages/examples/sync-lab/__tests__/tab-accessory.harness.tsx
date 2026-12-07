import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/telemetry/register";
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import "@flyck/spotlight/register";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { tabBarsState } from "nitro-ui-navigation";
import { appSlots, renderRouter, withTheme } from "@flyck/testing";
import { routeTree } from "../src/routeTree.gen";
import theme from "../src/theme";

// The app entry registers src/theme.ts; the player reads its primary colour.
withTheme(theme);

// The lab's tabs show the player slot as the tab bar's accessory: above the tab bar on every
// tab, with its own stack, and hidden with the tab bar.

async function launch(initialUrl: string) {
  const app = await renderRouter({ routeTree, initialUrl, context: { lab: "tab-accessory" }, slots: appSlots });
  await app.settle();
  return app;
}

const at = (app: Awaited<ReturnType<typeof launch>>) => app.router.state.location.pathname;

/** Waits for the tab bar and the player to both show, then returns where they sit. */
async function shown() {
  await waitFor(() => expect(tabBarsState()).toMatchObject({ tabBarShown: true, accessoryShown: true }), {
    timeout: 5000,
  });
  return tabBarsState();
}

const hidden = () =>
  waitFor(() => expect(tabBarsState()).toMatchObject({ tabBarShown: false, accessoryShown: false }), {
    timeout: 5000,
  });

describe("the tab bar's accessory", () => {
  it("sits directly above the tab bar, which sits at the bottom", async () => {
    const app = await launch("/a");
    const bars = await shown();
    expect(bars.tabBarBottom).toBeGreaterThan(bars.windowHeight - 48);
    expect(bars.accessoryBottom).toBeLessThanOrEqual(bars.tabBarTop + 1);
    expect(bars.tabBarTop - bars.accessoryBottom).toBeLessThan(24);
    app.expectInSync();
  });

  it("slot navigation changes only the accessory, and switching tabs keeps it", async () => {
    const app = await launch("/a");
    await shown();
    const player = app.router.slots.player!.router;
    await app.router.navigate({ to: "/queue", slot: "player" } as never);
    await app.settle();
    expect(player.state.location.pathname).toBe("/queue");
    expect(at(app)).toBe("/a");
    await app.router.navigate({ to: "/b" } as never);
    await app.settle();
    expect(at(app)).toBe("/b");
    expect(player.state.location.pathname).toBe("/queue");
    await shown();
    app.expectInSync();
  });

  it("back pops the tab's stack, not the player's", async () => {
    const app = await launch("/a");
    await shown();
    await app.router.navigate({ to: "/a/fullscreen" } as never);
    await app.settle();
    const player = app.router.slots.player!.router;
    await app.router.navigate({ to: "/queue", slot: "player" } as never);
    await app.settle();
    await app.swipeBack();
    expect(at(app)).toBe("/a");
    expect(player.state.location.pathname).toBe("/queue");
    app.expectInSync();
  });

  it("a screen that hides the tab bar hides the accessory too", async () => {
    const app = await launch("/a");
    await shown();
    await app.router.navigate({ to: "/a/fullscreen" } as never);
    await app.settle();
    await hidden();
    app.router.history.back();
    await app.settle();
    await shown();
    app.expectInSync();
  });

  it("a stack screen outside the tabs shows no player", async () => {
    const app = await launch("/controls");
    expect(at(app)).toBe("/controls");
    await hidden();
    app.expectInSync();
  });
});
