import "./register";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { PermissionName, PermissionStatus } from "./specs/Permissions.nitro";

const native = vi.hoisted(() => ({
  available: true,
  statuses: {} as Record<string, string>,
  // What the system prompt answers for each permission.
  answers: {} as Record<string, string>,
  prompts: [] as string[],
  settings: 0,
  check: async (name: string) => native.statuses[name] ?? "undetermined",
  request: async (name: string) => {
    native.prompts.push(name);
    native.statuses[name] = native.answers[name] ?? "granted";
    return native.statuses[name]!;
  },
  openSettings: async () => {
    native.settings += 1;
  },
}));
// Permission requests use this package's native host, including notifications.
vi.mock("./native", () => ({ nativePermissions: () => (native.available ? native : undefined) }));
import { RouterContext } from "flyck/kit";
import { createRouter } from "flyck";
import { Matches } from "flyck";
import { createRootRoute, createRoute } from "flyck";
import { createMiddleware } from "flyck";
import { permissions, requirePermission, isPermissionRequired } from "./index";
import type { PermissionComponentProps } from "./index";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 20));
const cleanups: (() => void)[] = [];

beforeEach(() => {
  native.available = true;
  native.statuses = {};
  native.answers = {};
  native.prompts = [];
  native.settings = 0;
});
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

describe("permissions api", () => {
  it("checks without prompting and requests through the system prompt", async () => {
    expect(await permissions.check("camera")).toBe("undetermined");
    expect(native.prompts).toEqual([]);
    expect(await permissions.request("camera")).toBe("granted");
    expect(native.prompts).toEqual(["camera"]);
  });

  it("does not prompt again for a granted or blocked permission", async () => {
    native.statuses.camera = "blocked";
    native.statuses.photos = "limited";
    expect(await permissions.request("camera")).toBe("blocked");
    expect(await permissions.request("photos")).toBe("limited");
    expect(native.prompts).toEqual([]);
  });

  it("prompts again for a denied permission", async () => {
    native.statuses.contacts = "denied";
    expect(await permissions.request("contacts")).toBe("granted");
  });

  it("requests notifications without the notifications package", async () => {
    expect(await permissions.request("notifications")).toBe("granted");
    expect(native.prompts).toEqual(["notifications"]);
  });

  it("opens the app's settings", async () => {
    await permissions.openSettings();
    expect(native.settings).toBe(1);
  });

  it("rejects without the native module", async () => {
    native.available = false;
    await expect(permissions.check("camera")).rejects.toThrow(/native module/);
  });
});

/** Props the last `permissionComponent` received. */
let shown: PermissionComponentProps | undefined;
const explain = (props: PermissionComponentProps): ReactNode => {
  shown = props;
  return `explain ${props.permission} ${props.status}`;
};

function setup(options: { permissions?: PermissionName[]; calls?: string[] } = {}) {
  const calls = options.calls ?? [];
  const root = createRootRoute({} as never);
  const home = createRoute({ getParentRoute: () => root, path: "/", component: () => "home" } as never);
  const guard = createMiddleware().handler(async ({ next }) => {
    calls.push("middleware");
    return next();
  });
  const scan = createRoute({
    getParentRoute: () => root,
    path: "scan",
    permissions: options.permissions ?? ["camera"],
    permissionComponent: explain,
    middleware: [guard],
    beforeLoad: () => {
      calls.push("beforeLoad");
    },
    loader: () => {
      calls.push("loader");
      return "scanner";
    },
    component: () => "scanner screen",
  } as never);
  const router = createRouter({ routeTree: root.addChildren([home, scan]), initialHref: "/" } as never);
  cleanups.push(() => router.disconnect());
  return { router, calls };
}

const render = (router: ReturnType<typeof setup>["router"]) =>
  renderToString(createElement(RouterContext.Provider, { value: router }, createElement(Matches)));

describe("route permissions", () => {
  it("shows the route's permissionComponent before its loaders when a permission is undetermined", async () => {
    shown = undefined;
    const { router, calls } = setup();
    await settle();
    await router.navigate({ to: "/scan" } as never);
    await settle();
    expect(render(router)).toContain("explain camera undetermined");
    // The route's own middleware ran, then the permission check stopped the chain.
    expect(calls).toEqual(["middleware"]);
    expect(native.prompts).toEqual([]);
  });

  it("requests on demand, then loads the route without reloading the others", async () => {
    shown = undefined;
    const { router, calls } = setup();
    await settle();
    await router.navigate({ to: "/scan" } as never);
    await settle();
    render(router);
    expect(await shown!.request()).toBe("granted");
    // Router-core holds a reset match pending for its minimum pending time before it commits.
    await vi.waitFor(() => expect(router.state.matches.at(-1)?.status).toBe("success"), { timeout: 3000 });
    expect(native.prompts).toEqual(["camera"]);
    expect(render(router)).toContain("scanner screen");
    expect(calls).toEqual(["middleware", "middleware", "beforeLoad", "loader"]);
  });

  it("offers openSettings for a blocked permission and continues once Settings grants it", async () => {
    shown = undefined;
    native.statuses.camera = "blocked";
    const { router } = setup();
    await settle();
    await router.navigate({ to: "/scan" } as never);
    await settle();
    expect(render(router)).toContain("explain camera blocked");
    await shown!.openSettings();
    expect(native.settings).toBe(1);
    expect(native.prompts).toEqual([]);
  });

  it("asks for each missing permission in order", async () => {
    shown = undefined;
    native.statuses.camera = "granted";
    const { router } = setup({ permissions: ["camera", "microphone"] });
    await settle();
    await router.navigate({ to: "/scan" } as never);
    await settle();
    expect(render(router)).toContain("explain microphone undetermined");
  });

  it("treats limited access as allowed", async () => {
    native.statuses.photos = "limited";
    const { router } = setup({ permissions: ["photos"] });
    await settle();
    await router.navigate({ to: "/scan" } as never);
    await settle();
    expect(render(router)).toContain("scanner screen");
  });

  it("throws a typed error from requirePermission", async () => {
    native.statuses.location = "denied" satisfies PermissionStatus;
    const middleware = requirePermission(["location"]);
    const error = await Promise.resolve(
      middleware.run({ context: {}, location: {} as never, params: {}, next: async () => ({}) as never }),
    ).catch((caught: unknown) => caught);
    expect(isPermissionRequired(error)).toBe(true);
    expect(error).toMatchObject({ permission: "location", status: "denied" });
  });
});

describe("auth, biometric and permissions on one route", () => {
  it("signs in first, then asks for biometrics, then checks permissions", async () => {
    const { defineExtension } = await import("flyck/kit");
    const mockBiometrics = () => {
      const prompts: string[] = [];
      const restore = defineExtension({
        name: "@flyck/auth",
        routeOptions: ["biometric"],
        gates: [
          {
            phase: "post",
            middleware: (options) =>
              options.biometric
                ? [
                    createMiddleware().handler(async ({ next }) => {
                      prompts.push("Unlock");
                      return next();
                    }),
                  ]
                : [],
          },
        ],
      });
      return { prompts, restore };
    };
    const { redirect } = await import("flyck");
    const calls: string[] = [];
    const mock = mockBiometrics();
    cleanups.push(() => mock.restore());
    let signedIn = false;
    native.statuses.camera = "granted";
    const check = native.check;
    native.check = async (name: string) => {
      calls.push(`permission:${name}`);
      return check(name);
    };
    cleanups.push(() => (native.check = check));
    const auth = createMiddleware().handler(async ({ next }) => {
      calls.push(`auth (prompts: ${mock.prompts.length})`);
      if (!signedIn) throw redirect({ to: "/login" } as never);
      return next();
    });
    const root = createRootRoute({} as never);
    const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
    const login = createRoute({ getParentRoute: () => root, path: "login" } as never);
    const scan = createRoute({
      getParentRoute: () => root,
      path: "scan",
      middleware: [auth],
      biometric: true,
      permissions: ["camera"],
      loader: () => void calls.push(`loader (prompts: ${mock.prompts.length})`),
    } as never);
    const router = createRouter({ routeTree: root.addChildren([home, login, scan]), initialHref: "/" } as never);
    cleanups.push(() => router.disconnect());
    await settle();

    await router.navigate({ to: "/scan" } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/login");
    expect(mock.prompts).toEqual([]);
    expect(calls).toEqual(["auth (prompts: 0)"]);

    calls.length = 0;
    signedIn = true;
    await router.navigate({ to: "/scan" } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/scan");
    expect(mock.prompts).toHaveLength(1);
    expect(calls).toEqual(["auth (prompts: 0)", "permission:camera", "loader (prompts: 1)"]);
  });
});
