import { cpSync, mkdirSync, mkdtempSync, writeFileSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import flyck from "./index";

let cleanup: string[] = [];
afterEach(() => {
  for (const path of cleanup) rmSync(path, { recursive: true, force: true });
  cleanup = [];
});

describe("flyck() with a symlinked app root", () => {
  it("generates against the real root, as the platform plugin and the bundler see it", async () => {
    const real = realpathSync(mkdtempSync(join(tmpdir(), "flyck-root-")));
    cpSync(join(import.meta.dirname, "../cli/__fixtures__/app"), real, { recursive: true });
    mkdirSync(join(real, "src/routes"), { recursive: true });
    writeFileSync(join(real, "src/routes/__root.tsx"), "export const Route = {};\n");
    writeFileSync(join(real, "src/routes/index.tsx"), "export const Route = {};\n");
    const link = `${real}-link`;
    symlinkSync(real, link, "dir");
    cleanup = [link, real];
    const plugins = flyck({ root: link, platform: "ios" });
    const routeTree = plugins.find((plugin) => plugin.name === "flyck:route-tree")!;
    const watched: string[] = [];
    await (routeTree.buildStart as (this: unknown) => Promise<void>).call({
      addWatchFile: (path: string) => watched.push(path),
    });
    expect(watched).toHaveLength(1);
    expect(watched[0]!.startsWith(`${real}/`)).toBe(true);
  });
});
