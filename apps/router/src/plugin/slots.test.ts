import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { createRouteGenerator } from "./generate";
import { defaultOptions } from "./options";

const fixture = join(import.meta.dirname, "__fixtures__/slots");
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const cache = "node_modules/.cache/nitro-router/slots";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-slots-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("slot route trees", () => {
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
