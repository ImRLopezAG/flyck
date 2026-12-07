import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { createRootRoute, createRoute } from "../router/route";
import { defineExtension } from "../extensions";
import { builtInFeaturePlugins } from "./features";
import { createRouteGenerator } from "./generate";
import { defaultOptions } from "./options";
import { declareOptionKeys } from "./registry";

const fixture = join(import.meta.dirname, "__fixtures__/basic");
let root: string;
const tree = () => readFileSync(join(root, "src/routeTree.gen.ts"), "utf8");
const prelude = () => join(root, "src/routeTree.prelude.gen.ts");
const firstImport = () =>
  tree()
    .split("\n")
    .find((line) => line.startsWith("import "));

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-prelude-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test("the generated tree imports the options prelude before any route", async () => {
  const context = { root, platform: "ios" };
  builtInFeaturePlugins(context, defaultOptions);
  await createRouteGenerator(root, defaultOptions, context).run();
  expect(firstImport()).toBe("import './routeTree.prelude.gen'");
  const source = readFileSync(prelude(), "utf8");
  expect(source).toContain(`import { declareExtensionOptions } from "flyck/extensions";`);
  expect(source).toContain(
    'name: "@flyck/auth",\n  routeOptions: ["biometric"],\n  rootOptions: ["auth", "biometric"],\n  registerKeys: ["auth"],',
  );
  expect(source).toContain(
    'name: "@flyck/permissions",\n  routeOptions: ["permissions", "permissionComponent"],\n  rootOptions: ["permissions", "permissionComponent"],',
  );
});

test("with no feature package there is no prelude, and the tree is unchanged", async () => {
  await createRouteGenerator(root, defaultOptions).run();
  const without = tree();
  await createRouteGenerator(root, defaultOptions, { root, platform: "android" }).run();
  expect(existsSync(prelude())).toBe(false);
  expect(tree()).toBe(without);
  expect(tree()).not.toContain("prelude");
});

test("an option whose package is installed but not registered fails at route construction", async () => {
  const context = { root, platform: "ios" };
  declareOptionKeys(context, "@acme/lock", { routeOptions: ["lock"], rootOptions: ["lockScreen"] });
  await createRouteGenerator(root, defaultOptions, context).run();
  // Run the prelude as the app bundle would, against this source tree's flyck.
  const runnable = join(root, "prelude.mjs");
  const extensions = pathToFileURL(join(import.meta.dirname, "../extensions/index.ts")).href;
  writeFileSync(runnable, readFileSync(prelude(), "utf8").replace('"flyck/extensions"', JSON.stringify(extensions)));
  await import(/* @vite-ignore */ pathToFileURL(runnable).href);

  const rootRoute = createRootRoute();
  expect(() => createRoute({ getParentRoute: () => rootRoute, path: "/", lock: true } as never)).toThrow(
    /flyck: option lock needs @acme\/lock\. Run flyck add/,
  );
  expect(() => createRootRoute({ lockScreen: {} } as never)).toThrow(/lockScreen needs @acme\/lock/);

  const remove = defineExtension({ name: "@acme/lock", routeOptions: ["lock"], rootOptions: ["lockScreen"] });
  try {
    expect(() => createRoute({ getParentRoute: () => rootRoute, path: "/", lock: true } as never)).not.toThrow();
  } finally {
    remove();
  }
});
