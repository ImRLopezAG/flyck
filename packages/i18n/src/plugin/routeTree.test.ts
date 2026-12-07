import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import flyck from "flyck/plugin";
import type { Plugin } from "rolldown";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import flyckI18n from "./index";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-i18n-tree-"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "app", dependencies: { flyck: "*" } }));
  mkdirSync(join(root, "src/routes"), { recursive: true });
  mkdirSync(join(root, "src/locales"), { recursive: true });
  writeFileSync(join(root, "src/router.tsx"), "export const getRouter = () => undefined;\n");
  writeFileSync(
    join(root, "src/routes/__root.tsx"),
    'import { createRootRoute } from "flyck";\n\nexport const Route = createRootRoute({});\n',
  );
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

async function generate(plugins: Plugin[]) {
  const routeTree = plugins.find((plugin) => plugin.name === "flyck:route-tree")!;
  await (routeTree.buildStart as (this: unknown) => Promise<void>).call({ addWatchFile() {} });
  return readFileSync(join(root, "src/routeTree.gen.ts"), "utf8").match(/interface Register \{([^}]*)\}/)![1]!;
}

test("app.json's @flyck/i18n/plugin entry registers its locales and translator in the route tree", async () => {
  const context = { root, platform: "ios" as const, mode: "development" as const };
  const i18n = flyckI18n(context, { locales: ["en", "es"] });
  const register = await generate(flyck(context, {}));
  expect(register).toContain("locales: readonly ['en', 'es']");
  expect(register).toContain("translator: import('@flyck/i18n').Translator");
  // The registration and config load at the top of the router entry, before the router exists.
  const inject = i18n.find((plugin) => plugin.name === "flyck:register:@flyck/i18n")!;
  const transform = inject.transform as (code: string, id: string) => { code: string } | null;
  expect(transform("export {};\n", join(root, "src/router.tsx"))?.code).toMatch(/^import "@flyck\/i18n\/entry";/);
});
