// notifications-routing — begin
import { describe, expect, it } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createMiddleware, createRootRoute, createRoute, redirect } from "nitro-router";
import { renderRouter, simulateNotificationTap } from "nitro-router/testing";

// Notification taps through simulateNotificationTap, warm and cold: the tap's URL goes through
// openUrl's pipeline with source notification, so tabs, stacks and auth guards apply.

function routeTree(session: { signedIn: boolean }, replies: string[]) {
  const screen = (name: string) => () => <Text>{name}</Text>;
  const guard = createMiddleware().handler(({ next }) => {
    if (!session.signedIn) throw redirect({ to: "/login" } as never);
    return next();
  });
  const root = createRootRoute();
  const login = createRoute({ getParentRoute: () => root, path: "login", component: screen("login") });
  const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs", middleware: [guard] });
  const notesTab = createRoute({ getParentRoute: () => tabs, path: "notes" });
  const notes = createRoute({ getParentRoute: () => notesTab, path: "/", component: screen("notes") });
  const note = createRoute({
    getParentRoute: () => notesTab,
    path: "$id",
    component: screen("note"),
    notification: { onAction: ({ text }) => void replies.push(text ?? "") },
  });
  const settingsTab = createRoute({ getParentRoute: () => tabs, path: "settings" });
  const settings = createRoute({ getParentRoute: () => settingsTab, path: "/", component: screen("settings") });
  return root.addChildren([
    login,
    tabs.addChildren([notesTab.addChildren([notes, note]), settingsTab.addChildren([settings])]),
  ]);
}

const linking = { prefixes: ["myapp://"] };

describe("notification routing", () => {
  it("a tap while on Settings opens the Notes tab with /notes beneath /notes/42", async () => {
    const app = await renderRouter({ routeTree: routeTree({ signedIn: true }, []), initialUrl: "/settings", linking });
    expect(await simulateNotificationTap(app, "myapp://notes/42")).toBe(true);
    expect(app.router.state.location.pathname).toBe("/notes/42");
    expect(app.router.state.location.state.source).toBe("notification");
    const outlets = app.router.outlets.snapshot().outlets;
    expect(outlets["/_tabs/notes"]?.map((entry) => entry.href)).toEqual(["/notes", "/notes/42"]);
    app.expectInSync();
  });

  it("a tap that launches the app signed out shows login first", async () => {
    const app = await simulateNotificationTap(
      { routeTree: routeTree({ signedIn: false }, []), linking },
      "myapp://notes/42",
    );
    expect(app.router.state.location.pathname).toBe("/login");
    expect(app.router.state.location.state.source).toBe("notification");
    app.expectInSync();
  });

  it("a cold-start tap opens its target with source notification", async () => {
    const app = await simulateNotificationTap({ routeTree: routeTree({ signedIn: true }, []), linking }, "/notes/42");
    expect(app.router.state.location.pathname).toBe("/notes/42");
    expect(app.router.state.location.state.source).toBe("notification");
    app.expectInSync();
  });

  it("a reply reaches the target route's onAction with its text", async () => {
    const replies: string[] = [];
    const app = await renderRouter({
      routeTree: routeTree({ signedIn: true }, replies),
      initialUrl: "/notes",
      linking,
    });
    await simulateNotificationTap(app, "myapp://notes/42", { action: "reply", text: "On my way" });
    expect(replies).toEqual(["On my way"]);
  });
});
// notifications-routing — end
