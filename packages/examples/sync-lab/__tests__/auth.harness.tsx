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
import { createAuth, requireAuth, type AuthAdapter, type AuthSession } from "@flyck/auth";
import { renderRouter } from "@flyck/testing";

// createAuth and requireAuth with a test adapter, against the native stacks: return-after-login
// for a deep link (F10) and stack resets on sign-out (AE26). Telemetry's identify and the
// devtools Session panel are checked by hand while signing in and out in the lab.

interface User {
  id: string;
}

function testAdapter(): AuthAdapter<User> {
  let session: AuthSession<User> | null = null;
  const listeners = new Set<(session: AuthSession<User> | null) => void>();
  const emit = () => listeners.forEach((listener) => listener(session));
  return {
    getSession: async () => session,
    signIn: async () => {
      session = { user: { id: "ada" } };
      emit();
      return session;
    },
    signOut: async () => {
      session = null;
      emit();
    },
    getToken: async () => (session === null ? null : "token"),
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function routeTree(auth: ReturnType<typeof createAuth<User>>) {
  const screen = (name: string) => () => <Text>{name}</Text>;
  const root = createRootRoute({ auth } as never);
  const home = createRoute({ getParentRoute: () => root, path: "/", component: screen("home") });
  const login = createRoute({ getParentRoute: () => root, path: "login", component: screen("login") });
  const authed = createRoute({
    getParentRoute: () => root,
    id: "_authed",
    middleware: [requireAuth({ redirectTo: "/login" })],
  } as never);
  const chats = createRoute({ getParentRoute: () => authed, path: "chats", component: screen("chats") } as never);
  const chat = createRoute({ getParentRoute: () => authed, path: "chats/$id", component: screen("chat") } as never);
  return root.addChildren([home, login, authed.addChildren([chats, chat])]);
}

const linking = { prefixes: ["myapp://"] };

describe("auth", () => {
  it("F10: a signed-out deep link goes to login, then to the target after sign-in", async () => {
    const auth = createAuth(testAdapter());
    const app = await renderRouter({ routeTree: routeTree(auth), initialUrl: "/", navigationFixes: true, linking });
    expect(await app.openUrl("myapp://chats/7")).toBe(true);
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/login"));
    expect(app.router.state.location.search).toEqual({ redirect: "/chats/7" });
    app.expectInSync();
    await auth.signIn();
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/chats/7"));
    app.expectInSync();
  });

  it("AE26: signing out resets the stack to login, and back reaches no protected screen", async () => {
    const auth = createAuth(testAdapter());
    await auth.signIn();
    const app = await renderRouter({
      routeTree: routeTree(auth),
      initialUrl: "/chats",
      navigationFixes: true,
      linking,
    });
    await app.router.navigate({ to: "/chats/$id", params: { id: "7" } } as never);
    await app.settle();
    await auth.signOut();
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/login"));
    const hrefs = app.router.outlets.snapshot().outlets.main!.map((entry) => entry.href);
    expect(hrefs.some((href) => href.startsWith("/chats"))).toBe(false);
    await app.settle();
    // Login is the only screen left, so back may change nothing; either way it must reach no protected screen.
    app.dispatchNative({ type: "GO_BACK" });
    await app.settle();
    expect(app.router.state.location.pathname.startsWith("/chats")).toBe(false);
  });
});
