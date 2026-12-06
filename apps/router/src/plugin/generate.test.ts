import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Generator, getConfig } from "@tanstack/router-generator";
import { rolldown } from "rolldown";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { currentCatalog } from "./devtools/catalog";
import { createRouteGenerator, fileRouteId } from "./generate";
import nitroRouter from "./index";
import { defaultOptions, parseOptions } from "./options";

const fixture = join(import.meta.dirname, "__fixtures__/basic");
let root: string;
const tree = () => readFileSync(join(root, "src/routeTree.gen.ts"), "utf8");
const routes = (path: string) => join(root, "src/routes", path);

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-gen-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test("the pinned generator's own output stays as recorded", async () => {
  const config = getConfig({ routesDirectory: "src/routes", generatedRouteTree: "src/routeTree.gen.ts" }, root);
  await new Generator({ config, root, writeRouteFiles: false }).run();
  await expect(tree()).toMatchFileSnapshot("__snapshots__/generator-raw.ts.snap");
});

describe("route tree generation", () => {
  test("generates a tree with no @tanstack/react-router import anywhere", async () => {
    await createRouteGenerator(root, defaultOptions).run();
    expect(tree()).not.toContain("@tanstack/react-router");
    expect(tree()).toContain("declare module 'nitro-router'");
    await expect(tree()).toMatchFileSnapshot("__snapshots__/route-tree.ts.snap");
  });

  test("the footer registers the router, typed from the configured routerEntry, __root's auth, and __root for toasts", async () => {
    await createRouteGenerator(root, { ...defaultOptions, routerEntry: "./app/router.tsx" }).run();
    expect(tree()).toContain("import type { getRouter } from './app/router'");
    expect(tree()).toContain("import type { RootAuth } from 'nitro-router'");
    const register = tree().match(/interface Register \{([^}]*)\}/)![1]!;
    expect(register.trim().split(/\s*\n\s*/)).toEqual([
      "router: Awaited<ReturnType<typeof getRouter>>",
      // followups: developers never write `declare module` (R50).
      "auth: RootAuth<typeof rootRouteImport>",
      // notifications-routing — begin
      "toastRoot: typeof rootRouteImport",
      // notifications-routing — end
    ]);
    // notifications-routing — begin
    expect(tree()).toContain("import { Route as rootRouteImport } from './routes/__root'");
    // notifications-routing — end
  });

  test("the footer registers src/theme.ts when the app has one", async () => {
    writeFileSync(join(root, "src/theme.ts"), "export default {};\n");
    await createRouteGenerator(root, defaultOptions).run();
    expect(tree()).toContain("import type theme from './theme'");
    const register = tree().match(/interface Register \{([^}]*)\}/)![1]!;
    expect(register).toContain("theme: typeof theme");
  });

  test("the footer registers src/flags.ts when the app has one, and not otherwise", async () => {
    await createRouteGenerator(root, defaultOptions).run();
    expect(tree()).not.toContain("flags");
    writeFileSync(join(root, "src/flags.ts"), "export default {};\n");
    await createRouteGenerator(root, defaultOptions).run();
    expect(tree()).toContain("import type flags from './flags'");
    const register = tree().match(/interface Register \{([^}]*)\}/)![1]!;
    expect(register).toContain("flags: typeof flags");
  });
  // i18n — begin
  test("the footer registers the locales of app.json's nitro-router/plugin/i18n entry", async () => {
    writeFileSync(
      join(root, "app.json"),
      JSON.stringify({ bundler: { plugins: [["nitro-router/plugin/i18n", { locales: ["en", "es"] }]] } }),
    );
    await createRouteGenerator(root, defaultOptions).run();
    const register = tree().match(/interface Register \{([^}]*)\}/)![1]!;
    expect(register).toContain("locales: readonly ['en', 'es']");
  });
  // i18n — end

  test("the footer maps each layout route to its navigator", async () => {
    await createRouteGenerator(root, defaultOptions).run();
    expect(tree()).toMatch(/interface RouteNavigators \{\s*'\/_tabs': 'tabs'\s*'\/_tabs\/': 'stack'\s*\}/);
  });

  test("a tab with no navigator of its own is recorded as the stack it renders", async () => {
    mkdirSync(routes("_tabs/inbox"), { recursive: true });
    writeFileSync(
      routes("_tabs/inbox/route.tsx"),
      'import { createFileRoute } from "nitro-router";\nexport const Route = createFileRoute("/_tabs/inbox")({});\n',
    );
    await createRouteGenerator(root, defaultOptions).run();
    expect(tree()).toContain("'/_tabs/inbox': 'stack'");
  });

  test("adding and deleting route files regenerates the tree", async () => {
    const generator = createRouteGenerator(root, defaultOptions);
    await generator.run();
    writeFileSync(
      routes("about.tsx"),
      'import { createFileRoute } from "nitro-router";\nexport const Route = createFileRoute("/about")({});\n',
    );
    await generator.run({ type: "create", path: routes("about.tsx") });
    expect(tree()).toContain("'/about'");
    unlinkSync(routes("about.tsx"));
    await generator.run({ type: "delete", path: routes("about.tsx") });
    expect(tree()).not.toContain("'/about'");
  });

  test("route files stay byte-identical and the tree is not rewritten on a second run", async () => {
    const generator = createRouteGenerator(root, defaultOptions);
    const before = readFileSync(routes("notes/$id.tsx"), "utf8");
    await generator.run();
    const written = statSync(join(root, "src/routeTree.gen.ts")).mtimeMs;
    await generator.run();
    expect(readFileSync(routes("notes/$id.tsx"), "utf8")).toBe(before);
    expect(statSync(join(root, "src/routeTree.gen.ts")).mtimeMs).toBe(written);
  });

  test("a new empty route file is scaffolded importing from nitro-router", async () => {
    const generator = createRouteGenerator(root, defaultOptions);
    await generator.run();
    mkdirSync(routes("settings"));
    writeFileSync(routes("settings/index.tsx"), "");
    await generator.run({ type: "create", path: routes("settings/index.tsx") });
    const scaffold = readFileSync(routes("settings/index.tsx"), "utf8");
    expect(scaffold).toContain('import { createFileRoute } from "nitro-router";');
    expect(scaffold).toContain('createFileRoute("/settings/")');
    expect(tree()).toContain("'/settings/'");
  });

  test("a navigator that is not a string literal fails naming the file", async () => {
    writeFileSync(
      routes("_tabs.tsx"),
      'import { createFileRoute } from "nitro-router";\nconst kind = "tabs";\nexport const Route = createFileRoute("/_tabs")({ navigator: kind });\n',
    );
    await expect(createRouteGenerator(root, defaultOptions).run()).rejects.toThrow(
      /_tabs\.tsx: "navigator" must be the string literal/,
    );
  });
});

test("a new route file's id follows TanStack's file naming", () => {
  const dir = "/app/src/routes";
  expect(fileRouteId(dir, `${dir}/settings/index.tsx`)).toBe("/settings/");
  expect(fileRouteId(dir, `${dir}/_tabs/a/route.tsx`)).toBe("/_tabs/a");
  expect(fileRouteId(dir, `${dir}/notes/$id.tsx`)).toBe("/notes/$id");
});

describe("plugin options", () => {
  test("defaults match TanStack's file routing", () => {
    expect(parseOptions(undefined)).toMatchObject({
      srcDirectory: "src",
      routesDirectory: "routes",
      generatedRouteTree: "routeTree.gen.ts",
      routerEntry: "./router.tsx",
      routeFileIgnorePrefix: "-",
      platformRoutes: "notFound",
    });
  });

  test("an unknown option key fails naming the key", () => {
    expect(() => parseOptions({ routeDir: "x" })).toThrow('Unknown nitro-router/plugin option "routeDir"');
  });
});

test("router-core's isServer resolves to the client module, even under node conditions", async () => {
  const plugins = nitroRouter({ root, platform: "ios", mode: "production" }, {}).filter(
    (plugin) => plugin.name === "nitro-router:client-mode",
  );
  const build = await rolldown({
    input: join(import.meta.dirname, "__fixtures__/isServer.ts"),
    cwd: import.meta.dirname,
    plugins,
    platform: "neutral",
    resolve: { conditionNames: ["node", "import"] },
  });
  const { output } = await build.generate({ format: "esm" });
  expect(output[0].code).toMatch(/isServer_default = false;/);
  expect(output[0].code).not.toContain("load-server");
});

describe("devtools catalog", () => {
  const catalog = () => currentCatalog().routes ?? [];

  test("lists each route with its navigator", async () => {
    await createRouteGenerator(root, defaultOptions).run();
    expect(catalog().find((route) => route.id === "/_tabs")).toEqual({
      id: "/_tabs",
      files: { shared: "src/routes/_tabs.tsx" },
      navigator: "tabs",
    });
  });

  const runFixture = async (name: string) => {
    rmSync(root, { recursive: true, force: true });
    cpSync(join(import.meta.dirname, "__fixtures__", name), root, { recursive: true });
    await createRouteGenerator(root, defaultOptions).run();
  };

  test("lists a route's platform variants", async () => {
    await runFixture("platform");
    expect(catalog().find((route) => route.id === "/notes/$id")).toEqual({
      id: "/notes/$id",
      files: { ios: "src/routes/notes/$id.ios.tsx", android: "src/routes/notes/$id.android.tsx" },
    });
  });

  test("lists a slot's routes under the slot", async () => {
    await runFixture("slots");
    expect(catalog().find((route) => route.slot === "player")).toEqual({
      id: "/queue",
      files: { shared: "src/routes/@player/queue.tsx" },
      slot: "player",
    });
  });
});
