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
import { mockBiometrics } from "@flyck/auth/testing";
import { renderRouter } from "@flyck/testing";

// Biometric unlock against the native stacks, with scripted prompt results: the cold-start lock
// screen and its retry (the built-in screen covers the navigators and nothing protected loads
// under it), the re-lock after lockAfter, an enrollment change going to login, and a
// `biometric: true` route asking on each entry and through a deep link. The real Face ID and
// fingerprint prompts are checked on device through the Simulator and emulator controls.

interface User {
  id: string;
}

function adapter(initial: AuthSession<User> | null): AuthAdapter<User> {
  let session = initial;
  return {
    getSession: async () => session,
    signIn: async () => (session = { user: { id: "ada" } }),
    signOut: async () => {
      session = null;
    },
    getToken: async () => (session === null ? null : "token"),
    onChange: () => () => {},
  };
}

function setup(now: () => number = Date.now) {
  const auth = createAuth(adapter({ user: { id: "ada" } }), {
    biometric: { enabled: () => true, lockAfter: "5m", prompt: "Unlock" },
    now,
  });
  const loaded: string[] = [];
  const screen = (name: string) => () => <Text>{name}</Text>;
  const root = createRootRoute({ auth } as never);
  const home = createRoute({ getParentRoute: () => root, path: "/", component: screen("home") });
  const login = createRoute({ getParentRoute: () => root, path: "login", component: screen("login") });
  const authed = createRoute({
    getParentRoute: () => root,
    id: "_authed",
    middleware: [requireAuth({ redirectTo: "/login" })],
  } as never);
  const notes = createRoute({
    getParentRoute: () => authed,
    path: "notes",
    loader: () => void loaded.push("notes"),
    component: screen("notes"),
  } as never);
  const payments = createRoute({
    getParentRoute: () => authed,
    path: "payments",
    biometric: true,
    component: screen("payments"),
  } as never);
  const routeTree = root.addChildren([home, login, authed.addChildren([notes, payments])]);
  return { auth, routeTree, loaded };
}

const linking = { prefixes: ["myapp://"] };

describe("biometric unlock", () => {
  it("a cancelled cold-start prompt shows the lock screen; a match resolves the last route", async () => {
    const mock = mockBiometrics();
    try {
      mock.next("cancel");
      const { auth, routeTree, loaded } = setup();
      // Nothing protected mounts under a locked cold start, so the navigators mount after the unlock.
      const rendering = renderRouter({ routeTree, initialUrl: "/notes", navigationFixes: true, linking });
      await waitFor(() => expect(auth.lock!.status()).toBe("locked"));
      expect(loaded).toEqual([]);
      expect(await auth.lock!.unlock()).toBe("success");
      const app = await rendering;
      await app.settle();
      expect(app.router.state.location.pathname).toBe("/notes");
      expect(loaded).toEqual(["notes"]);
      app.expectInSync();
    } finally {
      mock.restore();
    }
  });

  it("re-locks after lockAfter in the background, keeping the screen beneath", async () => {
    const mock = mockBiometrics();
    try {
      let now = 0;
      const { auth, routeTree } = setup(() => now);
      const app = await renderRouter({ routeTree, initialUrl: "/notes", navigationFixes: true, linking });
      await app.settle();
      expect(mock.shield.enabled).toBe(true);
      app.setAppState("background");
      now += 6 * 60_000;
      mock.next("cancel");
      app.setAppState("active");
      await waitFor(() => expect(auth.lock!.status()).toBe("locked"));
      await auth.lock!.unlock();
      await app.settle();
      expect(app.router.state.location.pathname).toBe("/notes");
      app.expectInSync();
    } finally {
      mock.restore();
    }
  });

  it("an enrollment change ends the session and goes to login", async () => {
    const mock = mockBiometrics();
    try {
      let now = 0;
      const { auth, routeTree } = setup(() => now);
      const app = await renderRouter({ routeTree, initialUrl: "/notes", navigationFixes: true, linking });
      await app.settle();
      mock.changeEnrollment();
      app.setAppState("background");
      now += 6 * 60_000;
      app.setAppState("active");
      await waitFor(() => expect(app.router.state.location.pathname).toBe("/login"));
      expect(auth.state().status).toBe("signedOut");
      app.expectInSync();
    } finally {
      mock.restore();
    }
  });

  it("a biometric route asks on each entry and through a deep link; a cancelled deep link lands home", async () => {
    const mock = mockBiometrics();
    try {
      const { routeTree } = setup();
      const app = await renderRouter({ routeTree, initialUrl: "/", navigationFixes: true, linking });
      await app.settle();
      const before = mock.prompts.length;
      mock.next("cancel");
      await app.openUrl("myapp://payments");
      expect(app.router.state.location.pathname).toBe("/");
      await app.openUrl("myapp://payments");
      expect(app.router.state.location.pathname).toBe("/payments");
      expect(mock.prompts.length - before).toBe(2);
      app.expectInSync();
    } finally {
      mock.restore();
    }
  });
});
