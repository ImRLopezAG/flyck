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

  it("in release, keeps dist but still opts the linked package out of the React Compiler", () => {
    const base = fixture();
    const plugin = workspaceSourcePlugin(join(base, "app"), "production");
    expect(
      (plugin.resolveId as (s: string, i: string) => string | null)("@x/ui", join(base, "app/src/main.tsx")),
    ).toBeNull();
    const transform = (id: string) =>
      (plugin.transform as (code: string, id: string) => { code: string } | null)("export {};", id);
    expect(transform(join(base, "packages/ui/dist/index.js"))?.code).toBe('"use no memo";export {};');
    expect(transform(join(base, "packages/ui/node_modules/dep/index.js"))).toBeNull();
    expect(transform(join(base, "app/src/main.tsx"))).toBeNull();
  });

  it("follows the export map's own condition order, and warns when a source file is missing", () => {
    const base = fixture();
    const exports = {
      ".": { default: "./dist/default.js", import: "./dist/index.js" },
      "./gone": { import: "./dist/gone.js" },
    };
    write(join(base, "packages/ui/package.json"), JSON.stringify({ name: "@x/ui", exports }));
    write(join(base, "packages/ui/src/default.ts"), "");
    const plugin = workspaceSourcePlugin(join(base, "app"));
    const warnings: string[] = [];
    const resolve = (source: string) =>
      (plugin.resolveId as (this: unknown, s: string, i: string) => string | null).call(
        { warn: (message: string) => warnings.push(message) },
        source,
        join(base, "app/src/main.tsx"),
      );
    expect(resolve("@x/ui")).toBe(join(base, "packages/ui/src/default.ts"));
    expect(resolve("@x/ui/gone")).toBeNull();
    resolve("@x/ui/gone");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("@x/ui/gone");
  });

  it("reads a root shorthand export as the package's main entry", () => {
    for (const exports of ["./dist/index.js", { import: "./dist/index.js" }]) {
      const base = fixture();
      write(join(base, "packages/ui/package.json"), JSON.stringify({ name: "@x/ui", exports }));
      const plugin = workspaceSourcePlugin(join(base, "app"));
      expect(
        (plugin.resolveId as (s: string, i: string) => string | null)("@x/ui", join(base, "app/src/main.tsx")),
      ).toBe(join(base, "packages/ui/src/index.ts"));
    }
  });

  it("tries the next condition when a nested one matches nothing, but stops at an explicit null", () => {
    const resolveWith = (exports: unknown) => {
      const base = fixture();
      write(join(base, "packages/ui/package.json"), JSON.stringify({ name: "@x/ui", exports }));
      const plugin = workspaceSourcePlugin(join(base, "app"));
      return {
        base,
        resolved: (plugin.resolveId as (s: string, i: string) => string | null)(
          "@x/ui",
          join(base, "app/src/main.tsx"),
        ),
      };
    };
    const fallsThrough = resolveWith({
      ".": { "nitro-ui": { browser: "./dist/browser.js" }, import: "./dist/index.js" },
    });
    expect(fallsThrough.resolved).toBe(join(fallsThrough.base, "packages/ui/src/index.ts"));
    expect(resolveWith({ ".": { "nitro-ui": null, import: "./dist/index.js" } }).resolved).toBeNull();
  });

  it.each([
    ["in a condition", { ".": { import: ["./dist/index.js"], default: "./dist/other.js" } }, "index.ts"],
    ["at the root", ["./dist/index.js", "./dist/other.js"], "index.ts"],
    ["with a nested array", [{ browser: "./dist/other.js" }, ["./dist/index.js"]], "index.ts"],
    [
      "with no matching candidate",
      { import: [{ browser: "./dist/other.js" }], default: "./dist/index.js" },
      "index.ts",
    ],
    ["with a null fallback", { import: [null, { browser: "./dist/index.js" }], default: "./dist/other.js" }, null],
    ["with an empty array", { import: [], default: "./dist/other.js" }, null],
    ["with a valid target after null", [null, "./dist/index.js"], "index.ts"],
    ["with a valid target after an invalid one", ["../invalid.js", "./dist/index.js"], "index.ts"],
    ["with a parent traversal before a valid target", ["./dist/../other.js", "./dist/index.js"], "index.ts"],
    [
      "with no source for the first target",
      { import: ["./dist/missing.js", "./dist/index.js"], default: "./dist/other.js" },
      null,
    ],
  ])("resolves an export array %s using Node's target order", (_scenario, exports, expected) => {
    const base = fixture();
    write(join(base, "packages/ui/package.json"), JSON.stringify({ name: "@x/ui", exports }));
    write(join(base, "packages/ui/src/other.ts"), "");
    write(join(base, "packages/ui/other.ts"), "");
    const plugin = workspaceSourcePlugin(join(base, "app"));
    const resolve = plugin.resolveId as (this: unknown, source: string, importer: string) => string | null;
    expect(resolve.call({ warn() {} }, "@x/ui", join(base, "app/src/main.tsx"))).toBe(
      expected === null ? null : join(base, "packages/ui/src", expected),
    );
  });

  it.each([
    ["in an array before a valid target", { import: [{ "0": "./dist/other.js" }, "./dist/index.js"] }],
    ["in a condition before a valid one", { "nitro-ui": { "0": "./dist/other.js" }, import: "./dist/index.js" }],
    ["beside a matching condition", { "1": "./dist/other.js", import: "./dist/index.js" }],
    ["in a nested array", [[{ "7": "./dist/other.js", import: "./dist/other.js" }], "./dist/index.js"]],
    ["mixing subpaths and conditions", { ".": "./dist/index.js", import: "./dist/other.js" }],
    ["mixing subpaths and an empty key", { ".": "./dist/index.js", "": "./dist/other.js" }],
  ])("leaves a package configuration Node rejects to the bundler: %s", (_scenario, exports) => {
    const base = fixture();
    write(join(base, "packages/ui/package.json"), JSON.stringify({ name: "@x/ui", exports }));
    write(join(base, "packages/ui/src/other.ts"), "");
    const plugin = workspaceSourcePlugin(join(base, "app"));
    const resolve = plugin.resolveId as (this: unknown, source: string, importer: string) => string | null;
    expect(resolve.call({ warn() {} }, "@x/ui", join(base, "app/src/main.tsx"))).toBeNull();
  });

  it.each([
    ["a key that only looks numeric", { import: [{ "01": "./dist/other.js" }, "./dist/index.js"] }],
    ["numeric keys in a branch that is never read", { import: "./dist/index.js", browser: { "0": "./dist/other.js" } }],
    ["numeric keys after the array target that matched", ["./dist/index.js", { "0": "./dist/other.js" }]],
    ["only subpaths", { ".": "./dist/index.js", "./0": "./dist/other.js" }],
  ])("still resolves a configuration Node accepts: %s", (_scenario, exports) => {
    const base = fixture();
    write(join(base, "packages/ui/package.json"), JSON.stringify({ name: "@x/ui", exports }));
    write(join(base, "packages/ui/src/other.ts"), "");
    const plugin = workspaceSourcePlugin(join(base, "app"));
    const resolve = plugin.resolveId as (this: unknown, source: string, importer: string) => string | null;
    expect(resolve.call({ warn() {} }, "@x/ui", join(base, "app/src/main.tsx"))).toBe(
      join(base, "packages/ui/src/index.ts"),
    );
  });

  it("silences rolldown's warning about the directive it adds", () => {
    const plugin = workspaceSourcePlugin("/app");
    const onLog = plugin.onLog as (level: string, log: { code?: string; message: string }) => boolean | undefined;
    expect(
      onLog("warn", {
        code: "MODULE_LEVEL_DIRECTIVE",
        message: 'Module level directives cause errors when bundled, "use no memo" in x was ignored.',
      }),
    ).toBe(false);
    expect(onLog("warn", { code: "MODULE_LEVEL_DIRECTIVE", message: '"use client" was ignored.' })).toBeUndefined();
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
