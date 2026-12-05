import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { flagsFile, flagsPlugin, FLAGS } from "./flags";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-flags-"));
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
    expect(serve().plugin.resolveId("virtual:nitro-router/theme")).toBeNull();
  });
});
