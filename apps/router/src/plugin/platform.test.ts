import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rolldown } from "rolldown";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { createRouteGenerator } from "./generate";
import nitroRouter from "./index";
import { defaultOptions } from "./options";

const fixture = join(import.meta.dirname, "__fixtures__/platform");
let root: string;
const tree = () => readFileSync(join(root, "src/routeTree.gen.ts"), "utf8");
const routes = (path: string) => join(root, "src/routes", path);

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-platform-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** Bundles the fixture app for one platform and returns the bundled module ids and code. */
async function bundle(platform: "ios" | "android", options: object = {}) {
  const plugins = nitroRouter({ root, platform, mode: "production" }, options);
  const build = await rolldown({
    input: join(root, "src/app.ts"),
    cwd: root,
    plugins,
    external: [/^nitro-router/, /^react/],
    platform: "neutral",
  });
  const { output } = await build.generate({ format: "esm" });
  const chunk = output[0];
  return { modules: Object.keys(chunk.modules), code: chunk.code };
}

describe("platform route variants", () => {
  test("variant files pair into one route each, never a /ios or /android path", async () => {
    await createRouteGenerator(root, defaultOptions).run();
    expect(tree()).toContain("'/settings/haptics'");
    expect(tree()).toContain("'/notes/$id'");
    expect(tree()).not.toMatch(/'\/[^']*\/(ios|android)'/);
    // The tree imports extension-less paths, which each platform resolves to its own file.
    expect(tree()).toContain("from './routes/notes/$id'");
    expect(tree()).toContain("from './routes/settings/haptics'");
  });

  test("the tree asserts that each route's two variants agree", async () => {
    await createRouteGenerator(root, defaultOptions).run();
    expect(tree()).toContain("import type { Route as NotesIdIosVariant } from './routes/notes/$id.ios'");
    expect(tree()).toContain("import type { Route as NotesIdAndroidVariant } from './routes/notes/$id.android'");
    expect(tree().replace(/\s+/g, " ")).toContain(
      "'/notes/$id': VariantsAgree< typeof NotesIdIosVariant, typeof NotesIdAndroidVariant >",
    );
  });

  test("with platformRoutes 'error', a one-platform route fails generation naming the file and both fixes", async () => {
    const run = createRouteGenerator(root, { ...defaultOptions, platformRoutes: "error" }).run();
    await expect(run).rejects.toThrow(/settings\/haptics\.ios\.tsx/);
    await expect(run).rejects.toThrow(/settings\/haptics\.android\.tsx/);
    await expect(run).rejects.toThrow(/platformRoutes/);
  });

  test("variants that disagree on their navigator fail generation", async () => {
    writeFileSync(
      routes("notes/$id.android.tsx"),
      'import { createFileRoute } from "nitro-router";\nexport const Route = createFileRoute("/notes/$id")({ navigator: "stack" });\n',
    );
    await expect(createRouteGenerator(root, defaultOptions).run()).rejects.toThrow(
      /notes\/\$id\.ios\.tsx and notes\/\$id\.android\.tsx must use the same navigator/,
    );
  });

  test("an Android bundle holds only Android route files, a not-found stub, and no on-disk tree", async () => {
    const { modules, code } = await bundle("android");
    expect(modules.some((id) => id.endsWith("notes/$id.android.tsx"))).toBe(true);
    expect(modules.some((id) => id.includes(".ios."))).toBe(false);
    expect(modules.some((id) => id.endsWith("routeTree.gen.ts"))).toBe(false);
    // The iOS-only route becomes a route that throws notFound() on Android.
    expect(code).toContain("notFound()");
    expect(code).toContain("android button");
    expect(code).not.toContain("shared button");
  });

  test("an iOS bundle holds the iOS variants and the shared file where there is no iOS one", async () => {
    const { modules, code } = await bundle("ios");
    expect(modules.some((id) => id.endsWith("notes/$id.ios.tsx"))).toBe(true);
    expect(modules.some((id) => id.endsWith("settings/haptics.ios.tsx"))).toBe(true);
    expect(modules.some((id) => id.includes(".android."))).toBe(false);
    expect(code).toContain("shared button");
    expect(code).not.toContain("android button");
  });

  test("a route with only .ios and .android files builds for both platforms", async () => {
    await expect(bundle("ios")).resolves.toBeDefined();
    await expect(bundle("android")).resolves.toBeDefined();
  });
});
