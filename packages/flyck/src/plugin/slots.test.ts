import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { createRouteGenerator } from "./generate";
import { defaultOptions } from "./options";

const fixture = join(import.meta.dirname, "__fixtures__/slots");
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const cache = "node_modules/.cache/flyck/tooling/slots";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-slots-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("per-platform build cache", () => {
  test("iOS and Android builds generate into their own folders, and can run at once", async () => {
    const ios = createRouteGenerator(root, defaultOptions, { root, platform: "ios" });
    const android = createRouteGenerator(root, defaultOptions, { root, platform: "android" });
    await Promise.all([ios.run(), android.run(), ios.run(), android.run()]);
    for (const platform of ["ios", "android"]) {
      const folder = `node_modules/.cache/flyck/${platform}`;
      expect(existsSync(join(root, folder, "routes/__root.tsx"))).toBe(true);
      expect(read(`${folder}/slots/index.js`)).toContain("root@player");
    }
    expect(existsSync(join(root, "node_modules/.cache/flyck/routes"))).toBe(false);
  });
});

describe("slot route trees", () => {
  test("a lazy companion defers the slot screen without adding a second path", async () => {
    writeFileSync(
      join(root, "src/routes/@player/queue.lazy.tsx"),
      'export const Route = createLazyFileRoute("/queue")({})',
    );
    await createRouteGenerator(root, defaultOptions).run();
    expect(read(`${cache}/root@player/tree.gen.js`)).toContain("@player/queue.lazy'");
    expect(read("src/routeTree.gen.ts")).toMatch(/player: '\/queue'\s*\}/);
  });

  test("a @name folder is a slot, not a path segment of the app's tree", async () => {
    await createRouteGenerator(root, defaultOptions).run();
    const tree = read("src/routeTree.gen.ts");
    expect(tree).not.toContain("@player");
    expect(tree.split("interface RouteSlots")[0]).not.toContain("'/queue'");
    expect(tree).toMatch(/interface RouteSlots \{\s*'?__root__'?: \{\s*player: '\/queue'\s*\}\s*\}/);
  });

  test("each slot gets its own untyped tree importing the slot's files, and the registry lists it", async () => {
    await createRouteGenerator(root, defaultOptions).run();
    const slotTree = read(`${cache}/root@player/tree.gen.js`);
    expect(slotTree).toContain("@player/queue'");
    expect(slotTree).toContain("from './routes/__root'");
    expect(slotTree).not.toContain("declare module");
    const registry = read(`${cache}/index.js`);
    expect(registry).toContain('import { routeTree as tree0 } from "./root@player/tree.gen.js"');
    expect(registry).toMatch(/import Default0 from "[^"]*src\/routes\/@player\/default"/);
    expect(registry).toContain('["__root__", "player", tree0, Default0]');
  });

  test("a slot that can be unmatched without default.tsx fails generation naming the slot folder", async () => {
    rmSync(join(root, "src/routes/@player/default.tsx"));
    await expect(createRouteGenerator(root, defaultOptions).run()).rejects.toThrow(/@player has no default\.tsx/);
  });

  test("an app without slots gets an empty registry", async () => {
    rmSync(join(root, "src/routes/@player"), { recursive: true });
    await createRouteGenerator(root, defaultOptions).run();
    expect(existsSync(join(root, cache, "index.js"))).toBe(true);
    expect(read(`${cache}/index.js`)).toContain("export const slots = [\n];");
  });
});

describe("a tabs layout's accessory", () => {
  // Moves the fixture's @player slot under a `_tabs` layout that shows it above its tab bar.
  const tabs = (options: string) => {
    mkdirSync(join(root, "src/routes/_tabs"), { recursive: true });
    writeFileSync(
      join(root, "src/routes/_tabs/home.tsx"),
      'import { createFileRoute } from "flyck";\nexport const Route = createFileRoute("/_tabs/home")({});\n',
    );
    writeFileSync(
      join(root, "src/routes/_tabs.tsx"),
      `import { createFileRoute } from "flyck";\nexport const Route = createFileRoute("/_tabs")({ ${options} });\n`,
    );
  };
  const tabsWithPlayer = (options: string) => {
    tabs(options);
    renameSync(join(root, "src/routes/@player"), join(root, "src/routes/_tabs/@player"));
  };

  test("an accessory naming the layout's own slot generates", async () => {
    tabsWithPlayer('navigator: "tabs", accessory: "player"');
    await createRouteGenerator(root, defaultOptions).run();
    expect(read("src/routeTree.gen.ts")).toMatch(/'\/_tabs': \{\s*player: '\/queue'\s*\}/);
  });

  test("an accessory naming an unknown slot fails generation naming the layout's slots", async () => {
    tabsWithPlayer('navigator: "tabs", accessory: "sidebar"');
    await expect(createRouteGenerator(root, defaultOptions).run()).rejects.toThrow(
      /accessory "sidebar" is not a slot of this layout; its slots are "player"/,
    );
  });

  test("a slot of another layout is not this layout's accessory", async () => {
    tabs('navigator: "tabs", accessory: "player"');
    await expect(createRouteGenerator(root, defaultOptions).run()).rejects.toThrow(/it has no slots/);
  });

  test("an accessory on a layout that is not tabs fails generation", async () => {
    tabsWithPlayer('navigator: "stack", accessory: "player"');
    await expect(createRouteGenerator(root, defaultOptions).run()).rejects.toThrow(
      /"accessory" needs navigator: "tabs"/,
    );
  });

  test("an accessory that is not a string literal fails generation", async () => {
    tabsWithPlayer('navigator: "tabs", accessory: ["player"][0]');
    await expect(createRouteGenerator(root, defaultOptions).run()).rejects.toThrow(
      /"accessory" must be a string literal/,
    );
  });
});
