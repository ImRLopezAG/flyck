import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Plugin } from "rolldown";
import { repoRoot, workspacePackages } from "./pack-all";

const packages = workspacePackages(repoRoot);
const byName = new Map(packages.map((entry) => [entry.manifest.name, entry]));
// A package typecheck can run while unrelated examples' plugins are still building.
// A workspace nested in an example, such as a native module, is not an app and has no routes.
const examples = packages.filter(
  ({ directory }) => directory.includes("/packages/examples/") && existsSync(join(directory, "app.json")),
);
const selected = process.argv.includes("--current")
  ? examples.filter(({ directory }) => directory === process.cwd())
  : examples;
if (selected.length === 0) throw new Error("No example found for route generation in " + process.cwd());
for (const { directory } of selected) {
  const app = JSON.parse(readFileSync(join(directory, "app.json"), "utf8")) as {
    bundler: { plugins: (string | [string, unknown])[] };
  };
  const context = { root: directory, platform: "ios", mode: "development" };
  const plugins: Plugin[] = [];
  for (const entry of app.bundler.plugins) {
    const [name, options] = typeof entry === "string" ? [entry, undefined] : entry;
    const parts = name.split("/");
    const packageName = name.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]!;
    const pkg = byName.get(packageName);
    if (!pkg) throw new Error(`Example plugin ${name} is not a workspace package.`);
    const subpath = name.slice(packageName.length);
    const exports = pkg.manifest.exports as Record<string, string | { import: string }>;
    const exported = exports[subpath ? `.${subpath}` : "."];
    const target = typeof exported === "string" ? exported : exported?.import;
    if (!target) throw new Error(`Example plugin ${name} has no import export.`);
    const mod = await import(pathToFileURL(join(pkg.directory, target)).href);
    const result = await mod.default(context, options);
    plugins.push(...[result].flat(Infinity).filter(Boolean));
  }
  // Factories register every footer before the core generator runs. Generating types
  // needs no native build, bundling, secret env files or app runtime.
  // The widget and notification registries' types come from the same hook.
  const generators = new Set(["flyck:route-tree", "flyck:widgets", "flyck:notifications"]);
  for (const plugin of plugins.filter(({ name }) => generators.has(name))) {
    const hook = typeof plugin.buildStart === "function" ? plugin.buildStart : plugin.buildStart?.handler;
    if (hook) await Reflect.apply(hook, { addWatchFile() {} }, [{}]);
  }
  console.log(`Generated example route types: ${directory}`);
}
