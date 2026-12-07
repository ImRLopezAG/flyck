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
import { afterEach, describe, expect, it, waitFor } from "nitro-ui-harness";
import { scrollSelectedTab, tabBarsState, tapTab } from "nitro-ui-navigation";
import { appSlots, renderRouter, withTheme } from "@flyck/testing";
import { routeTree } from "../src/routeTree.gen";
import { resetTabLab, tabLab } from "../src/tabLab";
import theme from "../src/theme";

withTheme(theme);

// The tab bar's variants: tap-to-root and scroll-to-top, a hidden tab, the search tab, a dot
// badge, and the bar options the harness can read back from the native bar.

async function launch(initialUrl: string) {
  const app = await renderRouter({ routeTree, initialUrl, context: { lab: "tab-variants" }, slots: appSlots });
  await app.settle();
  return app;
}

type App = Awaited<ReturnType<typeof launch>>;

const at = (app: App) => app.router.state.location.pathname;

/** Changes the lab's variants and renders the tabs again with them. */
async function set(app: App, change: Partial<typeof tabLab>) {
  Object.assign(tabLab, change);
  await app.router.invalidate();
  await app.settle();
}

const bar = () => tabBarsState();

afterEach(() => resetTabLab());

describe("tapping the selected tab", () => {
  it("pops its stack to the root, keeping the other tabs", async () => {
    const app = await launch("/a/1");
    expect(at(app)).toBe("/a/1");
    // A tap before the native stack has pushed the launch screen finds nothing to pop.
    await waitFor(() => app.expectInSync(), { timeout: 5000 });
    // The bar can still be coming in after the first render.
    await waitFor(() => tapTab(0), { timeout: 5000 });
    await waitFor(() => expect(at(app)).toBe("/a"), { timeout: 5000 });
    await app.settle();
    app.expectInSync();
  });

  it("scrolls to the top at the root, and stays on the route", async () => {
    const app = await launch("/a");
    await set(app, { showLab: true });
    await app.router.navigate({ to: "/c" } as never);
    await app.settle();
    await waitFor(() => expect(bar().selectedTitle).toBe("Lab"), { timeout: 5000 });
    // The list mounts after the tab first shows, so the scroll repeats until it has content.
    await waitFor(
      () => {
        scrollSelectedTab(600);
        expect(bar().scrollOffset).toBeGreaterThan(300);
      },
      { timeout: 5000 },
    );
    tapTab(2);
    await waitFor(() => expect(bar().scrollOffset).toBeLessThan(2), { timeout: 5000 });
    expect(at(app)).toBe("/c");
    app.expectInSync();
  });

  it("does one thing per tap: the first pops, the second scrolls", async () => {
    const app = await launch("/a");
    await set(app, { showLab: true });
    await app.router.navigate({ to: "/c" } as never);
    await app.settle();
    await waitFor(
      () => {
        scrollSelectedTab(600);
        expect(bar().scrollOffset).toBeGreaterThan(300);
      },
      { timeout: 5000 },
    );
    await app.router.navigate({ to: "/c/$row", params: { row: "4" } } as never);
    await app.settle();
    tapTab(2);
    await waitFor(() => expect(at(app)).toBe("/c"), { timeout: 5000 });
    await app.settle();
    // The list keeps its place after the pop; only a second tap scrolls it.
    expect(bar().scrollOffset).toBeGreaterThan(300);
    tapTab(2);
    await waitFor(() => expect(bar().scrollOffset).toBeLessThan(2), { timeout: 5000 });
  });
});

describe("bar changes from code", () => {
  it("are not taps: changing a bar option while a screen is pushed keeps the stack", async () => {
    const app = await launch("/a/1");
    for (const labels of ["selected", "unlabeled", "labeled"] as const) {
      await set(app, { labels });
    }
    await set(app, { badge: "dot", showLab: true });
    await app.settle();
    expect(at(app)).toBe("/a/1");
    app.expectInSync();
  });
});

describe("a hidden tab", () => {
  it("is left out of the bar until shown", async () => {
    const app = await launch("/a");
    await waitFor(() => expect(bar().tabTitles).toEqual(["Inbox", "Library"]), { timeout: 5000 });
    await set(app, { showLab: true });
    await waitFor(() => expect(bar().tabTitles).toEqual(["Inbox", "Library", "Lab"]), { timeout: 5000 });
  });

  it("shows while the router has it selected, and leaves again after", async () => {
    const app = await launch("/a");
    await app.router.navigate({ to: "/c" } as never);
    await app.settle();
    await waitFor(() => expect(bar()).toMatchObject({ selectedTitle: "Lab" }), { timeout: 5000 });
    expect(bar().tabTitles).toContain("Lab");
    await app.router.navigate({ to: "/b" } as never);
    await app.settle();
    await waitFor(() => expect(bar().tabTitles).toEqual(["Inbox", "Library"]), { timeout: 5000 });
  });

  it("keeps tab indices with a tab before it hidden: tapping a later tab lands on its route", async () => {
    const app = await launch("/a");
    await set(app, { showLab: true });
    // The native bar takes the shown tab after React settles; tap once it has three.
    await waitFor(() => expect(bar().tabTitles).toEqual(["Inbox", "Library", "Lab"]), { timeout: 5000 });
    tapTab(2);
    await waitFor(() => expect(at(app)).toBe("/c"), { timeout: 5000 });
    tapTab(1);
    await waitFor(() => expect(at(app)).toBe("/b"), { timeout: 5000 });
    app.expectInSync();
  });
});

describe("the search tab", () => {
  it("sits at the end of the bar and selects its own route", async () => {
    const app = await launch("/a");
    await set(app, { showLab: true, search: true });
    await waitFor(() => expect(bar().searchTabTitle).not.toBe(""), { timeout: 5000 });
    expect(bar().tabTitles.at(-1)).toBe(bar().searchTabTitle);
    tapTab(2);
    await waitFor(() => expect(at(app)).toBe("/c"), { timeout: 5000 });
    expect(bar().selectedTitle).toBe(bar().searchTabTitle);
  });
});

describe("badges", () => {
  it("shows a count, a dot, then none, with no stale text", async () => {
    const app = await launch("/a");
    await waitFor(() => expect(bar().badges[0]).toBe("3"), { timeout: 5000 });
    await set(app, { badge: "dot" });
    // Android draws Material's dot; iOS has no dot badge and shows none.
    const { Platform } = await import("nitro-ui-core");
    const dot = Platform.OS === "android" ? "dot" : "";
    await waitFor(() => expect(bar().badges[0]).toBe(dot), { timeout: 5000 });
    await set(app, { badge: "none" });
    await waitFor(() => expect(bar().badges[0]).toBe(""), { timeout: 5000 });
  });
});

describe("bar options", () => {
  it("defaults to every label and the system's minimise behaviour", async () => {
    await launch("/a");
    await waitFor(() => expect(bar()).toMatchObject({ labelVisibility: "labeled", minimizeBehavior: "automatic" }), {
      timeout: 5000,
    });
  });

  it("applies each label mode and minimise behaviour", async () => {
    const app = await launch("/a");
    for (const labels of ["auto", "selected", "unlabeled", "labeled"] as const) {
      await set(app, { labels });
      await waitFor(() => expect(bar().labelVisibility).toBe(labels), { timeout: 5000 });
    }
    await set(app, { minimize: "onScrollDown" });
    await waitFor(() => expect(bar().minimizeBehavior.toLowerCase()).toBe("onscrolldown"), { timeout: 5000 });
  });

  it("keeps the accessory expanded while the bar is at rest", async () => {
    await launch("/a");
    await waitFor(() => expect(bar()).toMatchObject({ accessoryShown: true, accessoryPlacement: "expanded" }), {
      timeout: 5000,
    });
  });

  it("gives the Android pill the theme's seeded colour, not Material's default", async () => {
    const { Platform } = await import("nitro-ui-core");
    if (Platform.OS !== "android") return;
    await launch("/a");
    // Material's baseline secondaryContainer, which a seeded theme replaces.
    const baseline = [0xe8def8ff, 0x4a4458ff];
    await waitFor(() => expect(bar().indicatorColor).not.toBe(0), { timeout: 5000 });
    expect(baseline).not.toContain(bar().indicatorColor);
  });
});
