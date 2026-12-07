import { existsSync, readdirSync, realpathSync } from "node:fs";
import { join, relative } from "node:path";
import { directDependencies, packageFolder, readManifest } from "./discover";

/** Version and native-linking invariants of the app's installed dependency graph. */
export function doctorPackages(root: string): string[] {
  const problems: string[] = [];
  const app = readManifest(root);
  const core = packageFolder(root, "flyck");
  if (core === undefined) return ["flyck is not installed."];
  const version = readManifest(core).version;
  for (const name of ["@flyck/ui", "@flyck/style"]) {
    if (app.dependencies?.[name] === undefined)
      problems.push(`${name} must be a direct dependency; run flyck setup.`);
  }
  const visited = new Set<string>();
  const copies = new Set<string>();
  const installedIn = (directory: string): string[] => {
    if (!existsSync(directory)) return [];
    return readdirSync(directory)
      .filter((name) => !name.startsWith("."))
      .flatMap((name) => {
        const path = join(directory, name);
        return name.startsWith("@") ? readdirSync(path).map((child) => join(path, child)) : [path];
      })
      .filter((path) => existsSync(join(path, "package.json")));
  };
  const visit = (folder: string) => {
    const real = realpathSync(folder);
    if (visited.has(real)) return;
    visited.add(real);
    const manifest = readManifest(real);
    if (manifest.name === "flyck") copies.add(real);
    if (manifest.name?.startsWith("@flyck/") && manifest.version !== version) {
      problems.push(
        `${manifest.name} has version ${manifest.version}; flyck has version ${version}. Install matching versions.`,
      );
    }
    // Isolated layouts (pnpm, bun) link each package to a store entry whose dependencies sit
    // beside it, so resolve from the real folder, as Node does at runtime.
    for (const name of Object.keys(directDependencies(manifest))) {
      const dependency = packageFolder(real, name);
      if (dependency !== undefined) visit(dependency);
    }
    // An extraneous nested copy can still be resolved by a package at runtime.
    for (const installed of installedIn(join(real, "node_modules"))) visit(installed);
  };
  visit(core);
  for (const name of Object.keys(directDependencies(app))) {
    const folder = packageFolder(root, name);
    if (folder !== undefined) visit(folder);
    else if (name.startsWith("@flyck/"))
      problems.push(
        `${name} is declared but not installed; run your package manager's install command.`,
      );
  }
  for (const installed of installedIn(join(root, "node_modules"))) visit(installed);
  if (copies.size > 1)
    problems.push(
      `Multiple copies of flyck are installed: ${[...copies].map((path) => relative(root, path)).join(", ")}. Deduplicate flyck.`,
    );
  return problems;
}
