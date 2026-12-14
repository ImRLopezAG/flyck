// Run from a Flyck checkout. Only the ignored Atlas lab files are generated.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const engine = process.argv[2] ?? "tailwind";
if (!["tailwind", "stylex"].includes(engine)) throw new Error("Choose tailwind or stylex");
const root = new URL("../../", import.meta.url);
const src = new URL("packages/examples/atlas/src/", root);
const output = new URL("generated/registry-lab/", src);
mkdirSync(output, { recursive: true });
const manifest = JSON.parse(readFileSync(new URL("registry.json", root), "utf8"));
const files = new Map();
for (const item of manifest.items.filter((item) => item.name.endsWith("-" + engine))) {
  for (const { path, target } of item.files) {
    const name = target.split("/").at(-1);
    if (files.has(name) && files.get(name) !== path) throw new Error("Conflicting source for " + name);
    files.set(name, path);
  }
}
for (const [name, path] of files) copyFileSync(new URL(path, root), new URL(name, output));
for (const name of ["fixture.tsx", "lab.tsx"]) copyFileSync(new URL(name, import.meta.url), new URL(name, output));
if (!files.size) throw new Error("Empty registry");
writeFileSync(
  new URL("engine.ts", output),
  'export const engine = "' + (engine === "stylex" ? "StyleX" : "Tailwind") + '";\n',
);
