import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defaultStylesheet } from "./tailwind";

let roots: string[] = [];
afterEach(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots = [];
});

function app(files: Record<string, string>, routerOptions?: Record<string, unknown>): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "flyck-style-css-")));
  roots.push(root);
  const plugin = routerOptions === undefined ? "flyck/plugin" : ["flyck/plugin", routerOptions];
  const all = { "app.json": JSON.stringify({ name: "App", bundler: { plugins: [plugin] } }), ...files };
  for (const [path, contents] of Object.entries(all)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), contents);
  }
  return root;
}

describe("the flyck Tailwind plugin's default stylesheet", () => {
  it("is global.css in the routes folder", () => {
    const root = app({ "src/app/global.css": "" }, { routesDirectory: "app" });
    expect(defaultStylesheet(root)).toBe(join(root, "src/app/global.css"));
  });

  it("names the routes folder's global.css when the app has none yet", () => {
    const root = app({});
    expect(defaultStylesheet(root)).toBe(join(root, "src/routes/global.css"));
  });

  it("falls back to src/global.css, where it used to live", () => {
    const root = app({ "src/global.css": "" }, { routesDirectory: "app" });
    expect(defaultStylesheet(root)).toBe(join(root, "src/global.css"));
  });

  it("prefers the routes folder when both exist, and follows srcDirectory", () => {
    const root = app(
      { "lib/global.css": "", "lib/app/global.css": "" },
      { srcDirectory: "lib", routesDirectory: "app" },
    );
    expect(defaultStylesheet(root)).toBe(join(root, "lib/app/global.css"));
  });
});
