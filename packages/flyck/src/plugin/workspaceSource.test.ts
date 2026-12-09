import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { selfContainedBundlePlugin, sourceForExport, splitSpecifier, workspaceSourcePlugin } from "./workspaceSource";

function write(path: string, text: string) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
}

function fixture() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "flyck-ws-")));
  const exports = {
    ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
    "./ios": { import: "./dist/ios/index.js" },
  };
  // A workspace package, linked into the app.
  write(join(base, "packages/ui/package.json"), JSON.stringify({ name: "@x/ui", exports }));
  write(join(base, "packages/ui/src/index.ts"), "");
  write(join(base, "packages/ui/src/ios/index.tsx"), "");
  // An installed package, which keeps its dist.
  write(join(base, "app/node_modules/@x/lib/package.json"), JSON.stringify({ name: "@x/lib", exports }));
  write(join(base, "app/node_modules/@x/lib/src/index.ts"), "");
  mkdirSync(join(base, "app/node_modules/@x"), { recursive: true });
  symlinkSync(join(base, "packages/ui"), join(base, "app/node_modules/@x/ui"));
  write(join(base, "app/src/main.tsx"), "");
  return base;
}

describe("workspaceSourcePlugin", () => {
  it("splits package specifiers", () => {
    expect(splitSpecifier("@flyck/ui/android")).toEqual(["@flyck/ui", "./android"]);
    expect(splitSpecifier("react")).toEqual(["react", "."]);
    expect(splitSpecifier("./local")).toBeUndefined();
    expect(splitSpecifier("\0virtual")).toBeUndefined();
  });

  it("maps a built export to its source file, and ignores the rest", () => {
    const base = fixture();
    expect(sourceForExport(join(base, "packages/ui"), "./dist/ios/index.js")).toBe(
      join(base, "packages/ui/src/ios/index.tsx"),
    );
    expect(sourceForExport(join(base, "packages/ui"), "./src/index.ts")).toBeUndefined();
  });

  it("resolves linked packages to src and leaves installed ones alone", () => {
    const base = fixture();
    const plugin = workspaceSourcePlugin(join(base, "app"));
    const resolve = (source: string) =>
      (plugin.resolveId as (s: string, i: string) => string | null)(source, join(base, "app/src/main.tsx"));
    const real = (path: string) => join(base, path);
    expect(resolve("@x/ui")).toBe(real("packages/ui/src/index.ts"));
    expect(resolve("@x/ui/ios")).toBe(real("packages/ui/src/ios/index.tsx"));
    expect(resolve("@x/ui/missing")).toBeNull();
    expect(resolve("@x/lib")).toBeNull();
    expect(resolve("./main")).toBeNull();
  });

  it("opts the resolved sources out of the React Compiler, and nothing else", () => {
    const base = fixture();
    const plugin = workspaceSourcePlugin(join(base, "app"));
    (plugin.resolveId as (s: string, i: string) => string | null)("@x/ui", join(base, "app/src/main.tsx"));
    const transform = (id: string) =>
      (plugin.transform as (code: string, id: string) => { code: string } | null)("export {};", id);
    expect(transform(join(base, "packages/ui/src/Form.tsx"))?.code).toBe('"use no memo";export {};');
    expect(transform(join(base, "app/src/main.tsx"))).toBeNull();
  });
});

describe("selfContainedBundlePlugin", () => {
  it("fails a bundle that still imports a module", () => {
    const plugin = selfContainedBundlePlugin();
    const errors: string[] = [];
    const context = { error: (message: string) => errors.push(message) };
    const run = (imports: string[]) =>
      (plugin.generateBundle as (this: unknown, o: unknown, b: unknown) => void).call(
        context,
        {},
        {
          "app.js": { type: "chunk", imports, dynamicImports: [] },
        },
      );
    run([]);
    expect(errors).toEqual([]);
    run(["@flyck/ui/android"]);
    expect(errors[0]).toContain("@flyck/ui/android");
  });
});
