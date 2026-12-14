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
import { createRootRoute, createRoute } from "flyck";
import { renderRouter, withTheme } from "@flyck/testing";
import { beforeEach, describe, expect, it, waitFor } from "nitro-ui-harness";
import { tabBarsState, tapTab } from "nitro-ui-navigation";
import { tabIcon } from "../../src/app/_tabs/modules/helpers/tab-icon";
import { Screen } from "./fixtures/components/Screen";
import { Text } from "./fixtures/components/Text";
import theme from "./fixtures/labTheme";

withTheme(theme);

// A tab route's onTabPress: native asks it before a tap on the bar item selects the tab or runs
// the selected tab's re-tap pop, and preventDefault() cancels the tap. `tapTab` goes through the
// same native path as a finger on the bar item.

const log: string[] = [];
const prevent = new Set<string>();

const onTabPress = (name: string) => (event: { preventDefault: () => void }) => {
  log.push(`press ${name}`);
  if (prevent.has(name)) event.preventDefault();
};

const label = (text: string) => () => (
  <Screen>
    <Text>{text}</Text>
  </Screen>
);

const root = createRootRoute();
const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" });
const first = createRoute({
  getParentRoute: () => tabs,
  path: "a",
  navigator: "stack",
  screen: { title: "First", tabBarIcon: tabIcon("tray", "ic_tab_chats") } as never,
  onTabPress: onTabPress("a"),
} as never);
const firstIndex = createRoute({ getParentRoute: () => first, path: "/", component: label("First tab") });
const detail = createRoute({ getParentRoute: () => first, path: "$id", component: label("Detail") });
const second = createRoute({
  getParentRoute: () => tabs,
  path: "b",
  navigator: "stack",
  screen: { title: "Second", tabBarIcon: tabIcon("books.vertical", "ic_tab_updates") } as never,
  onTabPress: onTabPress("b"),
} as never);
const secondIndex = createRoute({ getParentRoute: () => second, path: "/", component: label("Second tab") });

const routeTree = root.addChildren([
  tabs.addChildren([(first as any).addChildren([firstIndex, detail]), (second as any).addChildren([secondIndex])]),
]);

async function launch(initialUrl: string) {
  const app = await renderRouter({ routeTree, initialUrl });
  await app.settle();
  await waitFor(() => app.expectInSync(), { timeout: 5000 });
  // The bar can still be coming in after the first render.
  await waitFor(() => expect(tabBarsState().tabTitles).toEqual(["First", "Second"]), { timeout: 5000 });
  log.length = 0;
  return app;
}

type App = Awaited<ReturnType<typeof launch>>;
const at = (app: App) => app.router.state.location.pathname;

beforeEach(() => {
  log.length = 0;
  prevent.clear();
});

describe("onTabPress", () => {
  it("fires on the tapped tab's route before the switch", async () => {
    const app = await launch("/a");
    tapTab(1);
    await waitFor(() => expect(at(app)).toBe("/b"), { timeout: 5000 });
    expect(log).toEqual(["press b"]);
    expect(tabBarsState().selectedTitle).toBe("Second");
    await app.settle();
    app.expectInSync();
  });

  it("preventDefault keeps the current tab selected, natively and in the router", async () => {
    const app = await launch("/a");
    prevent.add("b");
    tapTab(1);
    await app.settle();
    expect(log).toEqual(["press b"]);
    expect(at(app)).toBe("/a");
    expect(tabBarsState().selectedTitle).toBe("First");
    app.expectInSync();
    // Allowed again, the same tap switches.
    prevent.clear();
    tapTab(1);
    await waitFor(() => expect(at(app)).toBe("/b"), { timeout: 5000 });
    expect(log).toEqual(["press b", "press b"]);
  });

  it("fires on a re-tap, and preventDefault keeps the tab's stack from popping", async () => {
    const app = await launch("/a/1");
    expect(at(app)).toBe("/a/1");
    prevent.add("a");
    tapTab(0);
    await app.settle();
    expect(log).toEqual(["press a"]);
    expect(at(app)).toBe("/a/1");
    app.expectInSync();
    prevent.clear();
    tapTab(0);
    await waitFor(() => expect(at(app)).toBe("/a"), { timeout: 5000 });
    expect(log).toEqual(["press a", "press a"]);
    await app.settle();
    app.expectInSync();
  });

  it("does not fire for a router navigation into the tab", async () => {
    const app = await launch("/a");
    await app.router.navigate({ to: "/b" } as never);
    await app.settle();
    expect(at(app)).toBe("/b");
    expect(tabBarsState().selectedTitle).toBe("Second");
    expect(log).toEqual([]);
  });
});
