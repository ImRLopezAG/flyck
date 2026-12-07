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

// Deep links through @flyck/testing's openUrl: the router builds the stack and native follows.

function routeTree() {
  const screen = (name: string) => () => <Text>{name}</Text>;
  const root = createRootRoute({ notFoundComponent: screen("lab not found") });
  const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" });
  const notes = createRoute({ getParentRoute: () => tabs, path: "notes" });
  const notesIndex = createRoute({ getParentRoute: () => notes, path: "/", component: screen("notes") });
  const note = createRoute({ getParentRoute: () => notes, path: "$id", component: screen("note") });
  const settings = createRoute({ getParentRoute: () => tabs, path: "settings" });
  const settingsIndex = createRoute({ getParentRoute: () => settings, path: "/", component: screen("settings") });
  return root.addChildren([
    tabs.addChildren([notes.addChildren([notesIndex, note]), settings.addChildren([settingsIndex])]),
  ]);
}

const linking = { prefixes: ["myapp://"] };

describe("deep links", () => {
  it("while on Settings, myapp://notes/42 activates Notes with /notes beneath, and back returns to /notes", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/settings", navigationFixes: true, linking });
    expect(await app.openUrl("myapp://notes/42")).toBe(true);
    const snapshot = app.router.outlets.snapshot();
    expect(snapshot.focused).toBe("/_tabs/notes");
    expect(snapshot.outlets["/_tabs/notes"]!.map((entry) => entry.href)).toEqual(["/notes", "/notes/42"]);
    app.expectInSync();
    await app.nativeBack();
    expect(app.router.state.location.pathname).toBe("/notes");
  });

  it("ignores a URL outside the prefixes", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/settings", linking });
    expect(await app.openUrl("otherapp://notes/42")).toBe(false);
    expect(app.router.state.location.pathname).toBe("/settings");
    app.expectInSync();
  });
});
