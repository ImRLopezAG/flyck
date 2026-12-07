import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute } from "flyck";
import { useAppState, useScreenActive } from "flyck/state";
import { renderRouter } from "@flyck/testing";

// App state through @flyck/testing's setAppState: hooks and router events follow the window.

const seen: Record<string, { appState: string; active: boolean }> = {};

/** Waits until the screen rendered with `expected`, since React commits the store update on a later tick. */
const shows = (name: string, expected: { appState?: string; active?: boolean }) =>
  waitFor(() => {
    const actual = seen[name]!;
    if (expected.appState !== undefined) expect(actual.appState).toBe(expected.appState);
    if (expected.active !== undefined) expect(actual.active).toBe(expected.active);
  });

function routeTree() {
  const screen = (name: string) =>
    function Screen() {
      const appState = useAppState();
      const active = useScreenActive();
      seen[name] = { appState, active };
      return <Text>{`${name} ${appState} ${String(active)}`}</Text>;
    };
  const root = createRootRoute();
  const notes = createRoute({ getParentRoute: () => root, path: "notes", component: screen("notes") });
  const note = createRoute({ getParentRoute: () => root, path: "notes/$id", component: screen("note") });
  return root.addChildren([notes, note]);
}

describe("app state", () => {
  it("backgrounding moves through inactive to background, foregrounding reverses it, each event once", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/notes" });
    const events: string[] = [];
    app.router.subscribe("onAppStateChange", (event) => events.push(event.state));
    await shows("notes", { appState: "active" });
    app.setAppState("inactive");
    await shows("notes", { appState: "inactive" });
    app.setAppState("background");
    await shows("notes", { appState: "background" });
    app.setAppState("active");
    await shows("notes", { appState: "active" });
    expect(events).toEqual(["inactive", "background", "inactive", "active"]);
  });

  it("useScreenActive is false for the screen below while active and for the top screen while backgrounded", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/notes" });
    await app.router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    await app.settle();
    await shows("note", { active: true });
    await shows("notes", { active: false });
    app.setAppState("background");
    await shows("note", { active: false });
    app.setAppState("active");
    await shows("note", { active: true });
  });
});
