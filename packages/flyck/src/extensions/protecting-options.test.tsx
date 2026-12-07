import { expect, it } from "vite-plus/test";
import { createRootRoute, createRoute } from "../router/route";
import { declareExtensionOptions } from "./define";
import { createExtensionRegistry } from "./registry";

it("rejects protecting options with no generated ownership and no registration", () => {
  const root = createRootRoute();
  expect(() => createRoute({ getParentRoute: () => root, path: "/locked", biometric: true } as never)).toThrow(
    /biometric.*flyck add auth/,
  );
  expect(() => createRoute({ getParentRoute: () => root, path: "/camera", permissions: ["camera"] } as never)).toThrow(
    /permissions.*flyck add permissions/,
  );
  expect(() => createRootRoute({ biometric: true } as never)).toThrow(/biometric.*flyck add auth/);
  expect(() => createRootRoute({ permissions: ["camera"] } as never)).toThrow(/permissions.*flyck add permissions/);
});

it("rejects protecting options when generated ownership is stale", () => {
  // An older prelude that declared other keys for the owners, or none at all.
  declareExtensionOptions({ name: "@flyck/auth", rootOptions: ["auth"] });
  declareExtensionOptions({ name: "@flyck/permissions" });
  const root = createRootRoute();
  expect(() => createRoute({ getParentRoute: () => root, path: "/locked", biometric: true } as never)).toThrow(
    /biometric.*flyck add auth/,
  );
  expect(() => createRoute({ getParentRoute: () => root, path: "/camera", permissions: ["camera"] } as never)).toThrow(
    /permissions.*flyck add permissions/,
  );
});

it("never lets another owner claim a protecting option", () => {
  const registry = createExtensionRegistry();
  expect(() => registry.declare({ name: "@flyck/other", routeOptions: ["biometric"] })).toThrow(
    /biometric.*@flyck\/auth.*@flyck\/other/,
  );
  expect(() => registry.define({ name: "@flyck/other", rootOptions: ["permissions"] })).toThrow(
    /permissions.*@flyck\/permissions.*@flyck\/other/,
  );
});

it("accepts protecting options once their owner registers", () => {
  const registry = createExtensionRegistry();
  registry.define({ name: "@flyck/auth", routeOptions: ["biometric"], rootOptions: ["auth", "biometric"] });
  expect(() => registry.assertOptions({ biometric: true }, "route")).not.toThrow();
  expect(() => registry.assertOptions({ permissions: ["camera"] }, "route")).toThrow(/flyck add permissions/);
  registry.define({ name: "@flyck/permissions", routeOptions: ["permissions"], rootOptions: ["permissions"] });
  expect(() => registry.assertOptions({ permissions: ["camera"] }, "route")).not.toThrow();
});

it("keeps undeclared non-protecting options unchecked", () => {
  const root = createRootRoute();
  expect(() => createRoute({ getParentRoute: () => root, path: "/x", notification: "a" } as never)).not.toThrow();
  expect(() => createRoute({ getParentRoute: () => root, path: "/y", toast: {} } as never)).not.toThrow();
});

it("rejects a flag-gated route until @flyck/flags registers, and leaves variant unreserved", () => {
  const root = createRootRoute();
  expect(() => createRoute({ getParentRoute: () => root, path: "/premium", flag: "premium" } as never)).toThrow(
    /flag.*flyck add flags/,
  );
  expect(() => createRootRoute({ flag: "premium" } as never)).toThrow(/flag.*flyck add flags/);
  // A variant only picks which screen renders; it never opens one, so it stays unreserved.
  expect(() => createRoute({ getParentRoute: () => root, path: "/v", variant: {} } as never)).not.toThrow();
  const registry = createExtensionRegistry();
  expect(() => registry.declare({ name: "@flyck/other", routeOptions: ["flag"] })).toThrow(
    /flag.*@flyck\/flags.*@flyck\/other/,
  );
  expect(() => registry.assertOptions({ flag: "premium" }, "route")).toThrow(/flyck add flags/);
  registry.define({
    name: "@flyck/flags",
    routeOptions: ["flag", "variant"],
    rootOptions: ["flags", "flag", "variant"],
  });
  expect(() => registry.assertOptions({ flag: "premium" }, "route")).not.toThrow();
  expect(() => registry.assertOptions({ flag: "premium" }, "root")).not.toThrow();
});
