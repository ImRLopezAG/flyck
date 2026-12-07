import "../../test/register";
import { defineExtension } from "../extensions";
import { createMiddleware } from "../middleware/createMiddleware";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const native = vi.hoisted(() => ({
  prompts: [] as string[],
  check: async () => "undetermined",
  request: async (name: string) => {
    native.prompts.push(name);
    return "granted";
  },
  openSettings: async () => {},
}));
// Unit tests run without Nitro's native runtime.
defineExtension({
  name: "@flyck/permissions",
  routeOptions: ["permissions"],
  gates: [
    {
      phase: "final",
      middleware: (options) =>
        options.permissions
          ? [
              createMiddleware().handler(async ({ next }) => {
                await native.request("camera");
                return next();
              }),
            ]
          : [],
    },
  ],
});

import { createRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { resetAppStates } from "../state/appState";
import { createAuth, type AuthAdapter, type AuthSession } from "./createAuth";
import { mockBiometrics, type MockBiometrics } from "./mockBiometrics";
import { requireAuth } from "./requireAuth";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 30));

let mock: MockBiometrics | undefined;
afterEach(() => {
  mock?.restore();
  mock = undefined;
  native.prompts = [];
  resetAppStates();
});

function signedOutAdapter(): AuthAdapter<{ id: string }> {
  let session: AuthSession<{ id: string }> | null = null;
  return {
    getSession: async () => session,
    signIn: async () => (session = { user: { id: "ada" } }),
    signOut: async () => {
      session = null;
    },
    getToken: async () => null,
    onChange: () => () => {},
  };
}

describe("a route behind sign-in, biometrics and a permission", () => {
  it("sends a signed-out user to login before asking for biometrics or the permission", async () => {
    mock = mockBiometrics();
    const auth = createAuth(signedOutAdapter(), {
      biometric: { enabled: () => true, lockAfter: 60_000, prompt: "Unlock" },
    } as never);
    const loaded: string[] = [];
    const root = createRootRoute({ auth } as never);
    const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
    const login = createRoute({ getParentRoute: () => root, path: "login" } as never);
    const authed = createRoute({
      getParentRoute: () => root,
      id: "_authed",
      middleware: [requireAuth({ redirectTo: "/login" })],
    } as never);
    const scan = createRoute({
      getParentRoute: () => authed,
      path: "scan",
      biometric: true,
      permissions: ["camera"],
      loader: () => void loaded.push("scan"),
    } as never);
    const router = createRouter({
      routeTree: root.addChildren([home, login, authed.addChildren([scan])]),
      initialHref: "/",
      linking: { prefixes: ["myapp://"] },
    } as never);
    await settle();
    await router.openUrl("myapp://scan");
    await settle();
    expect(router.state.location.pathname).toBe("/login");
    expect(mock.prompts).toEqual([]);
    expect(native.prompts).toEqual([]);
    expect(loaded).toEqual([]);
  });
});
