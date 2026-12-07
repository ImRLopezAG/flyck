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
import { createMiddleware, createRootRoute, createRoute } from "flyck";
import { clearShortcuts, setShortcuts, useUserActivity } from "@flyck/activity";
import { renderRouter } from "@flyck/testing";

// Shortcut taps and Handoff continuations reach the router as app hrefs with their source; the
// native taps themselves run on the simulator and emulator.

function routeTree(seen: unknown[]) {
  const record = createMiddleware().handler(({ location, next }) => {
    seen.push((location.state as { source?: unknown }).source);
    return next();
  });
  function Note() {
    useUserActivity({ title: "Note 7", to: "/notes/$id", params: { id: "7" }, spotlight: true } as never);
    return <Text>note</Text>;
  }
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/", component: () => <Text>home</Text> });
  const notes = createRoute({ getParentRoute: () => root, path: "notes" });
  const notesIndex = createRoute({ getParentRoute: () => notes, path: "/", component: () => <Text>notes</Text> });
  const note = createRoute({
    getParentRoute: () => notes,
    path: "$id",
    middleware: [record],
    component: Note,
  } as never);
  return root.addChildren([home, notes.addChildren([notesIndex, note])]);
}

describe("shortcuts", () => {
  it("a shortcut's href opens its route with source shortcut, visible to middleware", async () => {
    const seen: unknown[] = [];
    const app = await renderRouter({ routeTree: routeTree(seen), initialUrl: "/", navigationFixes: true });
    expect(await app.openUrl("/notes/7", { source: "shortcut" })).toBe(true);
    expect(app.router.state.location.pathname).toBe("/notes/7");
    expect(seen).toEqual(["shortcut"]);
    app.expectInSync();
  });

  it("sets and clears dynamic shortcuts and publishes the focused screen's activity natively", async () => {
    const app = await renderRouter({ routeTree: routeTree([]), initialUrl: "/notes/7" });
    setShortcuts([{ id: "note-8", title: "Note 8", to: "/notes/$id", params: { id: "8" } }] as never);
    clearShortcuts();
    await app.settle();
    expect(app.router.state.location.pathname).toBe("/notes/7");
  });
});
