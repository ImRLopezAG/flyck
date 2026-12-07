import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { systemBarsState } from "nitro-ui-navigation";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute, useScreenOptions } from "flyck";
import { renderRouter } from "@flyck/testing";

// Per-screen status bar and orientation, read back from what the system shows. The visible
// screen's options apply, and the screen below takes over again once it is popped.

const shows = (expected: Partial<ReturnType<typeof systemBarsState>>) =>
  waitFor(() => expect(systemBarsState()).toMatchObject(expected), { timeout: 3000 });

function HiddenBar() {
  useScreenOptions({ statusBarHidden: true });
  return <Text>hidden</Text>;
}

function stackTree() {
  const root = createRootRoute();
  const dark = createRoute({
    getParentRoute: () => root,
    path: "/",
    screen: { statusBarStyle: "dark" },
    component: () => <Text>dark</Text>,
  });
  const light = createRoute({
    getParentRoute: () => root,
    path: "light",
    screen: { statusBarStyle: "light" },
    component: () => <Text>light</Text>,
  });
  const hidden = createRoute({ getParentRoute: () => root, path: "hidden", component: HiddenBar });
  const video = createRoute({
    getParentRoute: () => root,
    path: "video",
    screen: { orientation: "landscape" },
    component: () => <Text>video</Text>,
  });
  return root.addChildren([dark, light, hidden, video]);
}

function tabsTree() {
  const root = createRootRoute();
  const tabs = createRoute({ getParentRoute: () => root, id: "_bars", navigator: "tabs" });
  const inbox = createRoute({ getParentRoute: () => tabs, path: "inbox", screen: { title: "Inbox" } });
  const inboxIndex = createRoute({
    getParentRoute: () => inbox,
    path: "/",
    screen: { statusBarStyle: "dark" },
    component: () => <Text>inbox</Text>,
  });
  const library = createRoute({ getParentRoute: () => tabs, path: "library", screen: { title: "Library" } });
  const libraryIndex = createRoute({
    getParentRoute: () => library,
    path: "/",
    screen: { statusBarStyle: "light" },
    component: () => <Text>library</Text>,
  });
  return root.addChildren([tabs.addChildren([inbox.addChildren([inboxIndex]), library.addChildren([libraryIndex])])]);
}

describe("status bar and orientation", () => {
  it("a light screen pushed over a dark one switches the bar, and popping restores it", async () => {
    const app = await renderRouter({ routeTree: stackTree(), initialUrl: "/" });
    await shows({ statusBarLightContent: false, statusBarHidden: false });
    await app.router.navigate({ to: "/light" } as never);
    await app.settle();
    await shows({ statusBarLightContent: true });
    await app.nativeBack();
    await app.settle();
    await shows({ statusBarLightContent: false });
  });

  it("useScreenOptions hides the bar on the next frame", async () => {
    const app = await renderRouter({ routeTree: stackTree(), initialUrl: "/" });
    await shows({ statusBarHidden: false });
    await app.router.navigate({ to: "/hidden" } as never);
    await waitFor(() => expect(systemBarsState().statusBarHidden).toBe(true), { timeout: 1000 });
    await app.settle();
    await app.nativeBack();
    await app.settle();
    await shows({ statusBarHidden: false });
  });

  it("a landscape screen rotates the interface, and popping returns to portrait", async () => {
    const app = await renderRouter({ routeTree: stackTree(), initialUrl: "/" });
    await shows({ landscape: false });
    await app.router.navigate({ to: "/video" } as never);
    await app.settle();
    await shows({ landscape: true });
    await app.nativeBack();
    await app.settle();
    await shows({ landscape: false });
  });

  it("switching tabs applies the target tab's top screen's options", async () => {
    const app = await renderRouter({ routeTree: tabsTree(), initialUrl: "/inbox" });
    await shows({ statusBarLightContent: false, statusBarHidden: false });
    await app.switchTab("/_bars/library");
    await app.settle();
    await shows({ statusBarLightContent: true });
    await app.switchTab("/_bars/inbox");
    await app.settle();
    await shows({ statusBarLightContent: false });
  });
});
