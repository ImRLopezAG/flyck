import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { barItemsState, sheetState } from "nitro-ui-navigation";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute } from "flyck";
import { renderRouter } from "@flyck/testing";

// When a native stack applies the screens of a React commit, raced against the navigations that
// overlap it: two pushes in one task or a frame apart, a replace, a back or a deep link while a
// push is still animating, a tab switch during a push, and a sheet opened over a push. Each screen
// carries its own bar button, so `barItemsState()` names the screen the native stack shows on top,
// not the one the router expects. Real back swipes, cancelled halfway, run on the simulator, since
// the harness cannot touch the screen.

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
// UIKit reports a spurious pop on its transition's didShow, after the animation.
const afterTransitions = () => pause(1500);

function tree() {
  const root = createRootRoute();
  const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" });
  // Each screen's own bar button names it in barItemsState().
  const page = (path: string, button: string) => ({
    path,
    screen: { title: button, headerRightItems: [{ title: button }] },
    component: () => <Text>{button}</Text>,
  });
  const notes = createRoute({ getParentRoute: () => tabs, path: "notes", screen: { title: "Notes" } });
  const notesIndex = createRoute({ getParentRoute: () => notes, ...page("/", "Notes list") } as never);
  const first = createRoute({ getParentRoute: () => notes, ...page("first", "First") } as never);
  const second = createRoute({ getParentRoute: () => notes, ...page("second", "Second") } as never);
  const compose = createRoute({
    getParentRoute: () => notes,
    path: "compose",
    presentation: "sheet",
    sheet: { detents: ["medium", "large"] },
    component: () => <Text>Compose</Text>,
  } as never);
  const settings = createRoute({ getParentRoute: () => tabs, path: "settings", screen: { title: "Settings" } });
  const settingsIndex = createRoute({ getParentRoute: () => settings, ...page("/", "Settings list") } as never);
  const about = createRoute({ getParentRoute: () => settings, ...page("about", "About") } as never);
  return root.addChildren([
    tabs.addChildren([
      notes.addChildren([notesIndex, first, second, compose]),
      settings.addChildren([settingsIndex, about]),
    ]),
  ]);
}

const linking = { prefixes: ["myapp://"] };
const notesTab = "/_tabs/notes";
const settingsTab = "/_tabs/settings";

async function launch() {
  const app = await renderRouter({ routeTree: tree(), initialUrl: "/notes", navigationFixes: true, linking });
  await waitFor(() => expect(barItemsState().headerRight).toEqual(["Notes list"]), { timeout: 5000 });
  return app;
}

type App = Awaited<ReturnType<typeof launch>>;

const hrefs = (app: App, outlet: string) =>
  app.router.outlets.snapshot().outlets[outlet]!.map((entry: { href: string }) => entry.href);

/**
 * Waits for router and native to agree, past any late pop UIKit reports, then for the native top
 * screen. Skip `topButton` while a sheet is open: two screens with bar items are then in the window.
 */
async function expectShown(app: App, location: string, topButton?: string) {
  await app.settle({ timeout: 5000 });
  await afterTransitions();
  app.expectInSync();
  expect(app.router.state.location.pathname).toBe(location);
  if (topButton === undefined) return;
  await waitFor(() => expect(barItemsState().headerRight).toEqual([topButton]), { timeout: 3000 });
}

describe("stack attach", () => {
  it("a push applies and its screen is on top", async () => {
    const app = await launch();
    await app.router.navigate({ to: "/notes/first" } as never);
    await expectShown(app, "/notes/first", "First");
    expect(hrefs(app, notesTab)).toEqual(["/notes", "/notes/first"]);
  });

  it("a pop returns to the screen below", async () => {
    const app = await launch();
    await app.router.navigate({ to: "/notes/first" } as never);
    await expectShown(app, "/notes/first", "First");
    app.router.history.back();
    await expectShown(app, "/notes", "Notes list");
    expect(hrefs(app, notesTab)).toEqual(["/notes"]);
  });

  it("two pushes in one task apply as one stack change, with both screens", async () => {
    const app = await launch();
    void app.router.navigate({ to: "/notes/first" } as never);
    await app.router.navigate({ to: "/notes/second" } as never);
    await expectShown(app, "/notes/second", "Second");
    expect(hrefs(app, notesTab).at(-1)).toBe("/notes/second");
  });

  it("a push a frame after another push ends with both screens", async () => {
    const app = await launch();
    void app.router.navigate({ to: "/notes/first" } as never);
    await pause(16);
    await app.router.navigate({ to: "/notes/second" } as never);
    await expectShown(app, "/notes/second", "Second");
    expect(hrefs(app, notesTab)).toEqual(["/notes", "/notes/first", "/notes/second"]);
  });

  it("a replace swaps the top screen", async () => {
    const app = await launch();
    await app.router.navigate({ to: "/notes/first" } as never);
    await expectShown(app, "/notes/first", "First");
    await app.router.navigate({ to: "/notes/second", replace: true } as never);
    await expectShown(app, "/notes/second", "Second");
    expect(hrefs(app, notesTab)).toEqual(["/notes", "/notes/second"]);
  });

  it("a native back while a push is still animating ends on the screen below", async () => {
    const app = await launch();
    await app.router.navigate({ to: "/notes/first" } as never);
    await pause(120);
    app.dispatchNative({ type: "GO_BACK" });
    await expectShown(app, "/notes", "Notes list");
    expect(hrefs(app, notesTab)).toEqual(["/notes"]);
  });

  it("a deep link opened while a push is still animating lands on the link's screen", async () => {
    const app = await launch();
    await app.router.navigate({ to: "/notes/first" } as never);
    await pause(100);
    expect(await app.openUrl("myapp://settings/about")).toBe(true);
    await expectShown(app, "/settings/about", "About");
    expect(app.router.outlets.snapshot().focused).toBe(settingsTab);
    expect(hrefs(app, settingsTab)).toEqual(["/settings", "/settings/about"]);
    expect(hrefs(app, notesTab)).toEqual(["/notes", "/notes/first"]);
  });

  it("a tab switch while a push is still animating keeps the push in its tab", async () => {
    const app = await launch();
    await app.router.navigate({ to: "/notes/first" } as never);
    await pause(100);
    await app.switchTab(settingsTab);
    await expectShown(app, "/settings", "Settings list");
    await app.switchTab(notesTab);
    await expectShown(app, "/notes/first", "First");
    expect(hrefs(app, notesTab)).toEqual(["/notes", "/notes/first"]);
  });

  it("a sheet opened while a push is still animating covers the pushed screen, which stays once it closes", async () => {
    const app = await launch();
    await app.router.navigate({ to: "/notes/first" } as never);
    await pause(100);
    await app.router.navigate({ to: "/notes/compose" } as never);
    await waitFor(() => expect(sheetState().open).toBe(true), { timeout: 5000 });
    await expectShown(app, "/notes/compose");
    await app.dismissSheet();
    await waitFor(() => expect(sheetState().open).toBe(false), { timeout: 5000 });
    await expectShown(app, "/notes/first", "First");
    expect(hrefs(app, notesTab)).toEqual(["/notes", "/notes/first"]);
  });

  it("a push while a sheet is open closes the sheet and pushes under it", async () => {
    const app = await launch();
    await app.router.navigate({ to: "/notes/compose" } as never);
    await waitFor(() => expect(sheetState().open).toBe(true), { timeout: 5000 });
    await app.settle();
    await app.router.navigate({ to: "/notes/second" } as never);
    await waitFor(() => expect(sheetState().open).toBe(false), { timeout: 5000 });
    await expectShown(app, "/notes/second", "Second");
  });
});
