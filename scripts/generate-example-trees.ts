import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Plugin } from "rolldown";
import { repoRoot, workspacePackages } from "./pack-all";

const packages = workspacePackages(repoRoot);
const byName = new Map(packages.map((entry) => [entry.manifest.name, entry]));
for (const { directory } of packages.filter(({ directory }) => directory.includes("/packages/examples/"))) {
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
