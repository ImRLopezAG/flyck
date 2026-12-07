import "@flyck/devtools/register";
// notifications-routing — begin
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import "@flyck/notifications/register";
import { describe, expect, it } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createMiddleware, createRootRoute, createRoute, redirect } from "flyck";
import { renderRouter } from "@flyck/testing";
import { simulateNotificationTap } from "@flyck/notifications/testing";

// Notification taps through simulateNotificationTap, warm and cold: the tap's URL goes through
// openUrl's pipeline with source notification, so tabs, stacks and auth guards apply. Actions
// and replies pass the same URL policy and guards before onAction runs.

function routeTree(session: { signedIn: boolean; sources?: unknown[] }, replies: string[]) {
  const screen = (name: string) => () => <Text>{name}</Text>;
  const guard = createMiddleware().handler(({ location, next }) => {
    session.sources?.push((location.state as { source?: unknown }).source);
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
    const session = { signedIn: false, sources: [] as unknown[] };
    const app = await simulateNotificationTap({ routeTree: routeTree(session, []), linking }, "myapp://notes/42");
    expect(app.router.state.location.pathname).toBe("/login");
    // The guard saw the tap's source; the redirect to login is a navigation of its own.
    expect(session.sources).toContain("notification");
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

  it("a reply after sign-out is dropped, and a tap on the same notification shows login", async () => {
    const session = { signedIn: true };
    const replies: string[] = [];
    const app = await renderRouter({ routeTree: routeTree(session, replies), initialUrl: "/settings", linking });
    session.signedIn = false;
    await simulateNotificationTap(app, "myapp://notes/42", { action: "reply", text: "Still there?" });
    expect(replies).toEqual([]);
    expect(await simulateNotificationTap(app, "myapp://notes/42")).toBe(true);
    expect(app.router.state.location.pathname).toBe("/login");
    app.expectInSync();
  });

  it("a reply whose URL linking.filter rejects is dropped", async () => {
    const replies: string[] = [];
    const app = await renderRouter({
      routeTree: routeTree({ signedIn: true }, replies),
      initialUrl: "/notes",
      linking: { ...linking, filter: (url: string) => !url.includes("/notes/42") },
    });
    await simulateNotificationTap(app, "myapp://notes/42", { action: "reply", text: "Filtered" });
    await simulateNotificationTap(app, "myapp://notes/7", { action: "reply", text: "Allowed" });
    expect(replies).toEqual(["Allowed"]);
  });

  it("a reply to a URL outside the linking prefixes is dropped", async () => {
    const replies: string[] = [];
    const app = await renderRouter({
      routeTree: routeTree({ signedIn: true }, replies),
      initialUrl: "/notes",
      linking,
    });
    await simulateNotificationTap(app, "https://evil.example/notes/42", { action: "reply", text: "Nope" });
    expect(replies).toEqual([]);
  });
});
// notifications-routing — end
