import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vite-plus/test";
import { addFeature, discoverModules } from "flyck/cli-kit";

const packageRoot = join(import.meta.dirname, "../..");
const manifest = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8")) as {
  flyck?: string;
};
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** Installs this package's real manifest, with its declared CLI module pointing at the source entry. */
function install(root: string) {
  const folder = join(root, "node_modules/@flyck/purchases");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "package.json"), JSON.stringify({ ...manifest, version: "1.2.3" }));
  expect(manifest.flyck).toBe("./dist/cli/index.js");
  const cli = join(folder, manifest.flyck!);
  mkdirSync(join(cli, ".."), { recursive: true });
  writeFileSync(cli, `export * from ${JSON.stringify(join(packageRoot, "src/cli/index.ts"))};\n`);
}

it("flyck add purchases installs, registers its bundler plugin once and runs setup", async () => {
  const root = mkdtempSync(join(tmpdir(), "flyck-add-purchases-"));
  roots.push(root);
  writeFileSync(join(root, "package.json"), JSON.stringify({ dependencies: { flyck: "1.2.3" } }));
  writeFileSync(join(root, "app.json"), JSON.stringify({ bundler: { plugins: ["flyck/plugin"] } }));
  mkdirSync(join(root, "node_modules/flyck"), { recursive: true });
  writeFileSync(join(root, "node_modules/flyck/package.json"), JSON.stringify({ name: "flyck", version: "1.2.3" }));
  let installs = 0;
  let setups = 0;
  const hooks = {
    install: () => {
      installs++;
      install(root);
    },
    setup: async () => {
      setups++;
      expect((await discoverModules(root)).map((entry) => entry.name)).toContain("@flyck/purchases");
      return { written: [], notes: [] };
    },
    log: () => {},
  };
  await addFeature(root, "purchases", hooks);
  await addFeature(root, "purchases", hooks);
  expect(JSON.parse(readFileSync(join(root, "app.json"), "utf8")).bundler.plugins).toEqual([
    "flyck/plugin",
    "@flyck/purchases/plugin",
  ]);
  expect(installs).toBe(1);
  expect(setups).toBe(2);
});
