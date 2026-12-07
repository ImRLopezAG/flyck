import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { shippedPackagePlugins } from "./shipped";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-shipped-"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "app", dependencies: { flyck: "1.0.0" } }));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** A stand-in for a shipped package whose plugin names itself and echoes the options it got. */
function fakePackage(name: string, modules = join(root, "node_modules")) {
  const folder = join(modules, name);
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, "package.json"),
    JSON.stringify({
      name,
      type: "module",
      // As the shipped packages publish it: an ESM-only export with types beside it.
      exports: { "./plugin": { types: "./plugin.d.ts", import: "./plugin.js" } },
    }),
  );
  writeFileSync(
    join(folder, "plugin.js"),
    `export default (context, options) => [{ name: ${JSON.stringify(name)} + ":" + context.platform + ":" + options.routerEntry }];\n`,
  );
}

test("an app gets the shipped packages' plugins with no app.json entry, ui registering before style", () => {
  fakePackage("@flyck/ui");
  fakePackage("@flyck/style");
  const plugins = shippedPackagePlugins({ root, platform: "ios" }, { routerEntry: "./router.tsx" });
  // Injected imports are prepended, so the plugin listed last registers first at runtime.
  expect(plugins.map((plugin) => plugin.name)).toEqual(["@flyck/style:ios:./router.tsx", "@flyck/ui:ios:./router.tsx"]);
});

test("an app without a shipped package builds and adds nothing for it", () => {
  fakePackage("@flyck/ui");
  expect(shippedPackagePlugins({ root, platform: "android" }, {}).map((plugin) => plugin.name)).toEqual([
    "@flyck/ui:android:undefined",
  ]);
});

/** Writes the app's installed flyck at `folder`, with nothing in it but its manifest. */
function flyckAt(folder: string) {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "package.json"), JSON.stringify({ name: "flyck", type: "module" }));
}

test("a nested install, with the shipped packages under flyck's own node_modules, still loads them", () => {
  const flyck = join(root, "node_modules", "flyck");
  flyckAt(flyck);
  fakePackage("@flyck/ui", join(flyck, "node_modules"));
  expect(shippedPackagePlugins({ root, platform: "ios" }, {}).map((plugin) => plugin.name)).toEqual([
    "@flyck/ui:ios:undefined",
  ]);
});

for (const store of [".pnpm/flyck@1.0.0", ".bun/flyck@1.0.0"]) {
  test(`an isolated install (${store.split("/")[0]}) loads the shipped packages beside flyck's real folder`, () => {
    const storeModules = join(root, "node_modules", store, "node_modules");
    flyckAt(join(storeModules, "flyck"));
    fakePackage("@flyck/style", storeModules);
    fakePackage("@flyck/ui", storeModules);
    symlinkSync(join(storeModules, "flyck"), join(root, "node_modules", "flyck"), "dir");
    expect(shippedPackagePlugins({ root, platform: "android" }, {}).map((plugin) => plugin.name)).toEqual([
      "@flyck/style:android:undefined",
      "@flyck/ui:android:undefined",
    ]);
  });
}
