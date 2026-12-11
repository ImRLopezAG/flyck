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

describe("flyck() navigators module", () => {
  /** The `virtual:flyck/navigators` source the build serves after the route tree's first run. */
  async function navigatorsModule(mode: "development" | "production", setup?: (root: string) => void) {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "flyck-navigators-")));
    cleanup.push(root);
    cpSync(join(import.meta.dirname, "__fixtures__/basic"), root, { recursive: true });
    setup?.(root);
    const plugins = flyck({ root, platform: "ios", mode });
    const routeTree = plugins.find((plugin) => plugin.name === "flyck:route-tree")!;
    await (routeTree.buildStart as (this: unknown) => Promise<void>).call({ addWatchFile: () => {} });
    const navigators = plugins.find((plugin) => plugin.name === "flyck:navigators")!;
    const id = (navigators.resolveId as (source: string) => string | null)("virtual:flyck/navigators")!;
    return (navigators.load as (id: string) => string | null)(id);
  }

  const addDrawer = (root: string) => {
    mkdirSync(join(root, "src/routes/_menu"), { recursive: true });
    writeFileSync(
      join(root, "src/routes/_menu.tsx"),
      'import { createFileRoute } from "flyck";\n\nexport const Route = createFileRoute("/_menu")({ navigator: "drawer" });\n',
    );
    writeFileSync(
      join(root, "src/routes/_menu/inbox.tsx"),
      'import { createFileRoute } from "flyck";\n\nexport const Route = createFileRoute("/_menu/inbox")({});\n',
    );
  };

  it("has no drawer for a route tree without a drawer layout, so the release build drops it", async () => {
    expect(await navigatorsModule("production")).toBe("export const hasDrawer = false;");
  });

  it("has the drawer for a route tree with a drawer layout", async () => {
    expect(await navigatorsModule("production", addDrawer)).toBe("export const hasDrawer = true;");
  });

  it("always has the drawer on the dev server, where a drawer layout can be added while it runs", async () => {
    expect(await navigatorsModule("development")).toBe("export const hasDrawer = true;");
  });
});
