import { describe, expectTypeOf, test } from "vite-plus/test";
import { createRootRoute, createRoute } from "../../src/index";
import { custom, defineFlags, useExperiment, useFlag } from "../../src/flags/index";

const flags = defineFlags({
  "new-editor": false,
  checkout: ["control", "green"],
});

// What the generated tree declares when the app has a src/flags.ts.
declare module "../../src/index" {
  interface Register {
    flags: typeof flags;
  }
}

describe("flag names", () => {
  test("useFlag takes a declared on/off flag and returns a boolean", () => {
    expectTypeOf(useFlag("new-editor")).toEqualTypeOf<boolean>();
    // @ts-expect-error `new-editr` is not declared
    useFlag("new-editr");
    // @ts-expect-error `checkout` is an experiment, not an on/off flag
    useFlag("checkout");
  });

  test("useExperiment takes a declared experiment and returns one of its variants", () => {
    expectTypeOf(useExperiment("checkout")).toEqualTypeOf<"control" | "green" | undefined>();
    // @ts-expect-error `new-editor` is an on/off flag, not an experiment
    useExperiment("new-editor");
    // @ts-expect-error `nope` is not declared
    useExperiment("nope");
  });
});

describe("route options", () => {
  const root = createRootRoute({ flags: { adapter: custom({ fetch: async () => ({}) }), cache: "mmkv" } });

  test("`flag` takes a declared on/off flag", () => {
    createRoute({ getParentRoute: () => root, path: "a", flag: "new-editor" });
    // @ts-expect-error not a declared flag
    createRoute({ getParentRoute: () => root, path: "b", flag: "nope" });
    // @ts-expect-error an experiment is not an on/off flag
    createRoute({ getParentRoute: () => root, path: "c", flag: "checkout" });
  });

  test("`variant` takes a declared experiment", () => {
    createRoute({
      getParentRoute: () => root,
      path: "d",
      variant: { experiment: "checkout", components: { green: () => null } },
    });
    // @ts-expect-error `new-editor` is not an experiment
    createRoute({ getParentRoute: () => root, path: "e", variant: { experiment: "new-editor", components: {} } });
  });

  test("__root's `flags` takes an adapter, and its cache and refresh are fixed choices", () => {
    // @ts-expect-error only the MMKV cache exists
    createRootRoute({ flags: { adapter: custom({ fetch: async () => ({}) }), cache: "memory" } });
    // @ts-expect-error `adapter` is required
    createRootRoute({ flags: { cache: "mmkv" } });
  });
});
