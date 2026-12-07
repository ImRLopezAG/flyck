import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { rolldown } from "rolldown";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { resolveConventions } from "./conventions";
import { createRouteGenerator } from "./generate";
import { defaultOptions, parseOptions, resolveRouterEntry } from "./options";
import { platformPlugin } from "./platform";
import { themeFile } from "./theme";

const fixture = join(import.meta.dirname, "__fixtures__/basic");
let root: string;
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const read = (path: string) => readFileSync(join(root, path), "utf8");

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-paths-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const IGNORE_COLOCATED = "(^|/)(modules|__tests__)(/|$)";

describe("convention paths", () => {
  test("with no options the route tree is byte-identical to one with every default spelled out", async () => {
    write("src/theme.ts", "export default {};\n");
    write("src/flags.ts", "export default {};\n");
    await createRouteGenerator(root, parseOptions(undefined)).run();
    const implicit = read("src/routeTree.gen.ts");
    rmSync(join(root, "src/routeTree.gen.ts"));
    const explicit = parseOptions({
      srcDirectory: "src",
      routesDirectory: "routes",
      generatedRouteTree: "routeTree.gen.ts",
      routerEntry: "router.tsx",
      themeEntry: "theme.ts",
      flagsEntry: "flags.ts",
    });
    await createRouteGenerator(root, explicit).run();
    expect(read("src/routeTree.gen.ts")).toBe(implicit);
    expect(implicit).toContain("import type { getRouter } from './router'");
    expect(implicit).toContain("import type theme from './theme'");
  });

  test("a routes folder named app keeps colocated modules/ and __tests__/ files, .ios ones too, out of the tree", async () => {
    renameSync(join(root, "src/routes"), join(root, "src/app"));
    write("src/app/notes/modules/NoteCard.tsx", "export const NoteCard = 1;\n");
    write("src/app/notes/modules/NoteCard.ios.tsx", "export const NoteCard = 2;\n");
    write("src/app/__tests__/notes.test.tsx", "export {};\n");
    const options = parseOptions({ routesDirectory: "app", routeFileIgnorePattern: IGNORE_COLOCATED });
    await createRouteGenerator(root, options).run();
    const tree = read("src/routeTree.gen.ts");
    expect(tree).toContain("from './app/notes/$id'");
    expect(tree).not.toMatch(/modules|__tests__/);
  });

  test("an invalid routeFileIgnorePattern fails naming the option", () => {
    expect(() => parseOptions({ routeFileIgnorePattern: "(" })).toThrow(/routeFileIgnorePattern/);
  });

  test("a custom srcDirectory moves the routes, tree and router entry with it", async () => {
    renameSync(join(root, "src"), join(root, "source"));
    await createRouteGenerator(root, parseOptions({ srcDirectory: "source" })).run();
    expect(read("source/routeTree.gen.ts")).toContain("import type { getRouter } from './router'");
    expect(resolveRouterEntry(root, { srcDirectory: "source" })).toBe(join(root, "source/router.tsx"));
  });

  test("routerEntry resolves from srcDirectory, not from the generated tree", async () => {
    const options = parseOptions({ generatedRouteTree: "generated/tree.gen.ts", routerEntry: "boot/router.tsx" });
    expect(resolveRouterEntry(root, options)).toBe(join(root, "src/boot/router.tsx"));
    await createRouteGenerator(root, options).run();
    expect(read("src/generated/tree.gen.ts")).toContain("import type { getRouter } from '../boot/router'");
  });

  test("custom theme, flags and tasks entries resolve from srcDirectory", () => {
    write("src/look/colors.tsx", "export default {};\n");
    write("src/config/features.ts", "export default {};\n");
    write("src/jobs/sync.ts", "export const Task = {};\n");
    write("src/tasks/ignored.ts", "export const Task = {};\n");
    const options = { themeEntry: "look/colors.tsx", flagsEntry: "config/features.ts", tasksDirectory: "jobs" };
    expect(themeFile(root, options)).toBe(join(root, "src/look/colors.tsx"));
    expect(resolveConventions(root, options).flagsEntry()).toBe(join(root, "src/config/features.ts"));
    expect(resolveConventions(root, options).tasksDirectory).toBe(join(root, "src/jobs"));
  });

  test("a configured entry that is missing fails naming its path", () => {
    expect(() => themeFile(root, { themeEntry: "look/colors.ts" })).toThrow(/themeEntry.*look\/colors\.ts/);
    expect(() => resolveConventions(root, { flagsEntry: "nope.ts" }).flagsEntry()).toThrow(/flagsEntry.*nope\.ts/);
    expect(() => resolveConventions(root, { tasksDirectory: "jobs" })).toThrow(/tasksDirectory.*jobs/);
  });

  test("false turns detection off even when the default file exists", () => {
    write("src/theme.ts", "export default {};\n");
    write("src/flags.tsx", "export default {};\n");
    write("src/tasks/sync.ts", "export const Task = {};\n");
    expect(themeFile(root)).toBe(join(root, "src/theme.ts"));
    expect(themeFile(root, { themeEntry: false })).toBeUndefined();
    expect(resolveConventions(root, { flagsEntry: false }).flagsEntry()).toBeUndefined();
    expect(resolveConventions(root, { tasksDirectory: false }).tasksDirectory).toBeUndefined();
  });

  test("defaults resolve to the src layout", () => {
    const paths = resolveConventions(root, defaultOptions);
    expect(paths.routesDirectory).toBe(join(root, "src/routes"));
    expect(paths.generatedRouteTree).toBe(join(root, "src/routeTree.gen.ts"));
    expect(paths.routerEntry).toBe(join(root, "src/router.tsx"));
    expect(paths.tasksDirectory).toBe(join(root, "src/tasks"));
  });
});

/** Bundles `src/main.ts` for one platform with only the platform plugin and tsconfig paths. */
async function bundle(platform: "ios" | "android", options: object = {}, appRoot = root) {
  const build = await rolldown({
    input: join(appRoot, "src/main.ts"),
    cwd: appRoot,
    tsconfig: join(appRoot, "tsconfig.json"),
    plugins: [platformPlugin(appRoot, parseOptions(options), platform)],
    external: [/^flyck/, /^react/],
    platform: "neutral",
  });
  const { output } = await build.generate({ format: "esm" });
  return { modules: Object.keys(output[0].modules), code: output[0].code };
}

describe("tsconfig paths aliases", () => {
  const ALIAS = JSON.stringify({ compilerOptions: { paths: { "@/*": ["./src/*"] } } });

  test("an alias with shared and .ios files picks the iOS file on iOS and the shared file on Android", async () => {
    write("tsconfig.json", ALIAS);
    write("src/main.ts", 'export { label } from "@/lib/label";\n');
    write("src/lib/label.ts", 'export const label = "shared label";\n');
    write("src/lib/label.ios.ts", 'export const label = "ios label";\n');
    expect((await bundle("ios")).code).toContain("ios label");
    const android = await bundle("android");
    expect(android.code).toContain("shared label");
    expect(android.code).not.toContain("ios label");
  });

  test("an alias to an iOS-only route resolves on iOS and is the not-found stub on Android", async () => {
    write("tsconfig.json", ALIAS);
    write("src/main.ts", 'export { Route } from "@/routes/haptics";\n');
    write("src/routes/haptics.ios.tsx", 'export const Route = "ios haptics";\n');
    expect((await bundle("ios")).code).toContain("ios haptics");
    const android = await bundle("android");
    expect(android.code).toContain("notFound()");
    expect(android.code).toContain('"/haptics"');
  });

  test("an ignored folder under the routes folder is never a not-found stub, through an alias or not", async () => {
    write("tsconfig.json", ALIAS);
    write(
      "src/main.ts",
      'export { Card } from "@/routes/modules/Card";\nexport { Row } from "./routes/modules/Row";\n',
    );
    write("src/routes/modules/Card.ios.tsx", 'export const Card = "ios card";\n');
    write("src/routes/modules/Row.ios.tsx", 'export const Row = "ios row";\n');
    const options = { routeFileIgnorePattern: IGNORE_COLOCATED };
    const ios = await bundle("ios", options);
    expect(ios.code).toContain("ios card");
    expect(ios.code).toContain("ios row");
    // On Android these are ordinary missing modules, not routes.
    await expect(bundle("android", options)).rejects.toThrow(/Card|Row/);
  });

  test("paths are read through an extends chain", async () => {
    write("tsconfig.base.json", JSON.stringify({ compilerOptions: { paths: { "~lib/*": ["./src/lib/*"] } } }));
    write("tsconfig.json", '{\n  // comments are allowed\n  "extends": "./tsconfig.base.json",\n}\n');
    write("src/main.ts", 'export { label } from "~lib/label";\n');
    write("src/lib/label.ts", 'export const label = "shared label";\n');
    write("src/lib/label.ios.ts", 'export const label = "ios label";\n');
    expect((await bundle("ios")).code).toContain("ios label");
  });

  test("a workspace package reached through an alias resolves its .ios file", async () => {
    const app = join(root, "app");
    write("app/tsconfig.json", JSON.stringify({ compilerOptions: { paths: { "@kit/*": ["../kit/src/*"] } } }));
    write("app/src/main.ts", 'export { label } from "@kit/label";\n');
    write("kit/src/label.ts", 'export const label = "shared kit";\n');
    write("kit/src/label.ios.ts", 'export const label = "ios kit";\n');
    expect((await bundle("ios", {}, app)).code).toContain("ios kit");
    expect((await bundle("android", {}, app)).code).toContain("shared kit");
  });

  test("an exact alias resolves its target's platform file, then the shared file", async () => {
    write("tsconfig.json", JSON.stringify({ compilerOptions: { paths: { "@button": ["./src/Button"] } } }));
    write("src/main.ts", 'export { label } from "@button";\n');
    write("src/Button.tsx", 'export const label = "shared button";\n');
    write("src/Button.ios.tsx", 'export const label = "ios button";\n');
    expect((await bundle("ios")).code).toContain("ios button");
    expect((await bundle("android")).code).toContain("shared button");
  });

  test("an alias whose target names an extension resolves the platform file with that extension", async () => {
    write(
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: { paths: { "@label": ["./src/lib/label.ts"], "#lib/*": ["./src/lib/*.ts"] } },
      }),
    );
    write("src/main.ts", 'export { label } from "@label";\nexport { label as other } from "#lib/label";\n');
    write("src/lib/label.ts", 'export const label = "shared label";\n');
    write("src/lib/label.ios.ts", 'export const label = "ios label";\n');
    const ios = await bundle("ios");
    expect(ios.code).toContain("ios label");
    expect(ios.code).not.toContain("shared label");
    expect((await bundle("android")).code).toContain("shared label");
  });

  test("an alias with several targets tries each target's platform file, then its shared file, in order", async () => {
    write(
      "tsconfig.json",
      JSON.stringify({ compilerOptions: { paths: { "@/*": ["./src/missing/*", "./src/first/*", "./src/second/*"] } } }),
    );
    write("src/main.ts", 'export { label } from "@/label";\n');
    write("src/first/label.ts", 'export const label = "first shared";\n');
    write("src/second/label.ios.ts", 'export const label = "second ios";\n');
    const ios = await bundle("ios");
    expect(ios.code).toContain("first shared");
    expect(ios.code).not.toContain("second ios");
    write("src/first/label.ios.ts", 'export const label = "first ios";\n');
    expect((await bundle("ios")).code).toContain("first ios");
  });

  test("a bare package import is never retried with a platform suffix", async () => {
    write("tsconfig.json", ALIAS);
    const plugin = platformPlugin(root, parseOptions(undefined), "ios");
    const resolve = vi.fn(async () => null);
    const resolveId = plugin.resolveId as (this: unknown, source: string, importer: string) => Promise<unknown>;
    expect(await resolveId.call({ resolve }, "some-package/thing", join(root, "src/main.ts"))).toBeNull();
    expect(resolve).not.toHaveBeenCalled();
  });
});
