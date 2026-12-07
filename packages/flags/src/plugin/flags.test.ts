import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { flagsFile, flagsPlugin, FLAGS, FLAGS_REGISTER } from "./flags";
import flyckFlags from "./index";
import { optionDeclarations } from "../../../flyck/src/plugin/registry";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-flags-"));
  mkdirSync(join(root, "src"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** Calls the plugin's hooks the way the bundler does, with a stub for `addWatchFile`. */
function serve() {
  const plugin = flagsPlugin(root) as unknown as {
    resolveId(source: string): string | null;
    load(this: { addWatchFile(file: string): void }, id: string): string | null;
  };
  const resolved = plugin.resolveId(FLAGS);
  const watched: string[] = [];
  return {
    resolved,
    code: resolved === null ? null : plugin.load.call({ addWatchFile: (f) => watched.push(f) }, resolved),
    watched,
    plugin,
  };
}

describe("flags plugin", () => {
  test("without src/flags.ts the entry gets no declaration", () => {
    expect(flagsFile(root)).toBeUndefined();
    expect(serve().code).toBe("export const flags = undefined;");
  });

  test("with src/flags.ts the entry gets its default export, and the file is watched", () => {
    const file = join(root, "src/flags.ts");
    writeFileSync(file, "export default {};\n");
    const { code, watched } = serve();
    expect(code).toBe(`export { default as flags } from ${JSON.stringify(file)};`);
    expect(watched).toEqual([file]);
  });

  test("src/flags.tsx counts too, and other module ids are left to other plugins", () => {
    writeFileSync(join(root, "src/flags.tsx"), "export default {};\n");
    expect(flagsFile(root)).toBe(join(root, "src/flags.tsx"));
    expect(serve().plugin.resolveId("virtual:flyck/theme")).toBeNull();
  });
});

describe("@flyck/flags/plugin", () => {
  test("the injected registration installs the extension and the app's declaration", () => {
    const plugin = flagsPlugin(root) as unknown as {
      resolveId(source: string): string | null;
      load(this: unknown, id: string): string | null;
    };
    const code = plugin.load.call({}, plugin.resolveId(FLAGS_REGISTER)!);
    expect(code).toContain('from "@flyck/flags/register"');
    expect(code).toContain("registerFlagDeclaration(flags);");
  });

  test("declares the flag options and the flags Register key, and follows flagsEntry from app.json", () => {
    mkdirSync(join(root, "src/config"));
    writeFileSync(join(root, "src/config/features.ts"), "export default {};\n");
    writeFileSync(
      join(root, "app.json"),
      JSON.stringify({ bundler: { plugins: [["flyck/plugin", { flagsEntry: "config/features.ts" }]] } }),
    );
    const context = { root, platform: "ios" };
    flyckFlags(context);
    const tree = { importPath: (file: string) => `./${relative(join(root, "src"), file).replace(/\.ts$/, "")}` };
    expect(optionDeclarations(context, tree)).toContainEqual({
      name: "@flyck/flags",
      routeOptions: ["flag", "variant"],
      rootOptions: ["flags", "flag", "variant"],
      registerKeys: ["flags"],
    });
  });

  test("rejects options of its own", () => {
    expect(() => flyckFlags({ root }, { flagsEntry: "x.ts" })).toThrow(/takes no options/);
  });
});
