import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import plugin, { linkedModules, moduleEntry } from "./index";

const packageRoot = new URL("..", import.meta.url).pathname;
const apps: string[] = [];

/** An app folder that installs this package, with `modules` as its app.json list. */
function app(modules: string[] | undefined): string {
  const root = mkdtempSync(join(tmpdir(), "flyck-device-"));
  apps.push(root);
  mkdirSync(join(root, "node_modules/@flyck"), { recursive: true });
  symlinkSync(packageRoot, join(root, "node_modules/@flyck/device"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "app", dependencies: { "@flyck/device": "*" } }));
  writeFileSync(join(root, "app.json"), JSON.stringify({ name: "App", ...(modules ? { modules } : {}) }));
  return root;
}

function resolve(root: string, source: string): string | undefined {
  const errors: string[] = [];
  const hook = plugin({ root }).resolveId as (this: unknown, source: string) => unknown;
  try {
    hook.call(
      {
        error: (message: string) => {
          throw new Error(message);
        },
      },
      source,
    );
  } catch (error) {
    errors.push((error as Error).message);
  }
  return errors[0];
}

afterEach(() => {
  for (const root of apps.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("linkedModules", () => {
  it("finds the device modules app.json lists", () => {
    const root = app(["Modules/*", moduleEntry("audio"), moduleEntry("haptics")]);
    expect([...linkedModules(root)].sort()).toEqual(["audio", "haptics"]);
  });

  it("links none by default", () => {
    expect(linkedModules(app(undefined)).size).toBe(0);
  });
});

describe("plugin", () => {
  it("lets a linked module through, with its subpaths", () => {
    const root = app([moduleEntry("audio")]);
    expect(resolve(root, "@flyck/device/audio")).toBeUndefined();
    expect(resolve(root, "@flyck/device/audio/ui")).toBeUndefined();
    expect(resolve(root, "react")).toBeUndefined();
  });

  it("fails the build for a module the app imports but does not link", () => {
    const root = app([moduleEntry("haptics")]);
    expect(resolve(root, "@flyck/device/audio/ui")).toContain('Add "node_modules/@flyck/device/audio" to "modules"');
  });

  it("takes no options", () => {
    expect(() => plugin({ root: app(undefined) }, { modules: ["audio"] })).toThrow("takes no options");
  });
});
