import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import flyck from "flyck/plugin";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";

// This package, installed in the app the way flyck finds it: flyck loads its built `./plugin`.
const uiPackage = join(dirname(fileURLToPath(import.meta.url)), "../..");
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-ui-tree-"));
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({ name: "app", dependencies: { flyck: "*", "@flyck/ui": "*" } }),
  );
  mkdirSync(join(root, "node_modules/@flyck"), { recursive: true });
  symlinkSync(uiPackage, join(root, "node_modules/@flyck/ui"), "dir");
  mkdirSync(join(root, "src/routes"), { recursive: true });
  writeFileSync(
    join(root, "src/routes/__root.tsx"),
    'import { createRootRoute } from "flyck";\n\nexport const Route = createRootRoute({});\n',
  );
  writeFileSync(
    join(root, "src/routes/index.tsx"),
    'import { createFileRoute } from "flyck";\n\nexport const Route = createFileRoute("/")({});\n',
  );
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test("the real ui plugin, loaded by flyck/plugin, registers toastRoot and imports its register module in the route tree", async () => {
  const plugins = flyck({ root, platform: "ios", mode: "development" }, {});
  const routeTree = plugins.find((plugin) => plugin.name === "flyck:route-tree")!;
  const buildStart = routeTree.buildStart as (this: unknown) => Promise<void>;
  await buildStart.call({ addWatchFile() {} });

  const tree = readFileSync(join(root, "src/routeTree.gen.ts"), "utf8");
  expect(tree).toContain("import '@flyck/ui/register'");
  const register = tree.match(/interface Register \{([^}]*)\}/)![1]!;
  expect(register).toContain("toastRoot: typeof rootRouteImport");
});
