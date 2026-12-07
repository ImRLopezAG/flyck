import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute } from "flyck";
import { renderRouter } from "@flyck/testing";

// Navigation state restoration through @flyck/testing's killAndRestore: the relaunched
// router rebuilds the saved stacks and native follows.

function routeTree() {
  const screen = (name: string) => () => <Text>{name}</Text>;
  const root = createRootRoute();
  const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" });
  const notes = createRoute({ getParentRoute: () => tabs, path: "notes" });
  const notesIndex = createRoute({ getParentRoute: () => notes, path: "/", component: screen("notes") });
  const note = createRoute({ getParentRoute: () => notes, path: "$id", component: screen("note") });
  const settings = createRoute({ getParentRoute: () => tabs, path: "settings" });
  const settingsIndex = createRoute({ getParentRoute: () => settings, path: "/", component: screen("settings") });
  const about = createRoute({ getParentRoute: () => settings, path: "about", component: screen("about") });
  return root.addChildren([
    tabs.addChildren([notes.addChildren([notesIndex, note]), settings.addChildren([settingsIndex, about])]),
  ]);
}

const notesTab = "/_tabs/notes";
const settingsTab = "/_tabs/settings";

describe("restore", () => {
  it("after an OS kill restores every tab's stack and the focused tab; after a swipe-kill starts at the initial route", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/notes", restoreState: { enabled: true } });
    await app.router.navigate({ to: "/settings/about" } as never);
    await app.settle();
    await app.router.navigate({ to: "/notes/1" } as never);
    await app.settle();
    await app.router.navigate({ to: "/notes/2" } as never);
    await app.settle();

    const restored = await app.killAndRestore();
    await restored.settle({ timeout: 8000 });
    const snapshot = restored.router.outlets.snapshot();
    expect(snapshot.focused).toBe(notesTab);
    expect(snapshot.outlets[notesTab]!.map((entry) => entry.href)).toEqual(["/notes", "/notes/1", "/notes/2"]);
    expect(snapshot.outlets[settingsTab]!.map((entry) => entry.href)).toEqual(["/settings", "/settings/about"]);
    expect(restored.router.state.location.pathname).toBe("/notes/2");
    restored.expectInSync();
    await restored.nativeBack();
    expect(restored.router.state.location.pathname).toBe("/notes/1");

    const fresh = await restored.killAndRestore({ by: "user" });
    await fresh.settle();
    expect(fresh.router.outlets.snapshot().outlets[notesTab]!.map((entry) => entry.href)).toEqual(["/notes"]);
    expect(fresh.router.state.location.pathname).toBe("/notes");
    fresh.expectInSync();
  }, 30000);
});
