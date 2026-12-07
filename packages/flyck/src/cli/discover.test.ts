import { cpSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vite-plus/test";
import { contributedLinking, discoverModules } from "./discover";
import { doctorPackages } from "./doctor";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const json = (path: string, value: unknown) => writeFileSync(path, JSON.stringify(value));
function app() {
  const root = mkdtempSync(join(tmpdir(), "flyck-discovery-"));
  roots.push(root);
  json(join(root, "package.json"), {
    dependencies: { flyck: "1", "@flyck/maps": "1" },
    optionalDependencies: { "@flyck/optional": "1" },
    devDependencies: { "@flyck/dev": "1" },
  });
  for (const name of ["flyck", "@flyck/maps", "@flyck/optional", "@flyck/dev", "@flyck/transitive"]) {
    const folder = join(root, "node_modules", name);
    mkdirSync(folder, { recursive: true });
    json(join(folder, "package.json"), {
      name,
      version: name === "@flyck/maps" ? "2" : "1",
      type: "module",
      flyck: "./cli.mjs",
    });
    cpSync(join(import.meta.dirname, "__fixtures__/cli-module.mjs"), join(folder, "cli.mjs"));
  }
  return root;
}

it("loads CLI declarations only from runtime direct dependencies, including optional packages", async () => {
  const root = app();
  const modules = await discoverModules(root);
  expect(modules.map((entry) => entry.name)).toEqual(["@flyck/maps", "@flyck/optional", "flyck"]);
  expect(modules[0]!.module.commands?.[0]?.name).toBe("maps");
  expect(modules[0]!.module.defaultPlugin).toEqual(["@flyck/maps/plugin", { enabled: true }]);
  expect(contributedLinking(root, { schemes: ["app"] }, modules).schemes).toEqual(["app", "maps-callback"]);
});

it("reports unequal package versions, missing direct UI/style, and nested copies of flyck", () => {
  const root = app();
  const nested = join(root, "node_modules/@flyck/maps/node_modules/flyck");
  mkdirSync(nested, { recursive: true });
  json(join(nested, "package.json"), { name: "flyck", version: "1" });
  json(join(root, "node_modules/@flyck/maps/package.json"), {
    name: "@flyck/maps",
    version: "2",
    dependencies: { flyck: "1" },
  });
  const problems = doctorPackages(root).join("\n");
  expect(problems).toContain("@flyck/maps");
  expect(problems).toContain("version 2");
  expect(problems).toContain("@flyck/ui");
  expect(problems).toContain("@flyck/style");
  expect(problems).toContain("Multiple copies of flyck");
});
