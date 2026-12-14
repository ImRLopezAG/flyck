import { existsSync, readdirSync, realpathSync } from "node:fs";
import { join, relative } from "node:path";
import { directDependencies, packageFolder, readManifest } from "./discover";
import { lockstepDrift } from "./lockstep";
import { findPackageManager, managerCommands } from "./package-manager";

export interface PackageProblem {
  message: string;
  /** The command that fixes it. */
  fix: string;
}

/** Version and native-linking invariants of the app's installed dependency graph, each with its fix. */
export function packageProblems(root: string): PackageProblem[] {
  const problems: PackageProblem[] = [];
  const manager = findPackageManager(root).name;
  const { exec, add } = managerCommands(manager);
  const app = readManifest(root);
  const core = packageFolder(root, "flyck");
  if (core === undefined) return [{ message: "flyck is not installed.", fix: `${add} flyck` }];
  const version = readManifest(core).version;
  for (const name of ["@flyck/ui", "@flyck/style"]) {
    if (app.dependencies?.[name] === undefined)
      problems.push({ message: `${name} must be a direct dependency; run flyck setup.`, fix: `${exec} flyck setup` });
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
  const reported = new Set<string>();
  const visit = (folder: string) => {
    const real = realpathSync(folder);
    if (visited.has(real)) return;
    visited.add(real);
    const manifest = readManifest(real);
    if (manifest.name === "flyck") copies.add(real);
    // The changesets fixed group: flyck and every published @flyck/* package share one version.
    // Private packages, such as the workspace's own tsconfig, never publish, so they are left out.
    const published = manifest.private === true ? [] : [{ name: manifest.name ?? "", version: manifest.version }];
    for (const drift of lockstepDrift(published, version)) {
      if (drift.name === "flyck") continue;
      const key = `${drift.name}@${drift.version}`;
      if (reported.has(key)) continue;
      reported.add(key);
      problems.push({
        message: `${drift.name} has version ${drift.version}; flyck has version ${version}. Install matching versions.`,
        fix: `${add} ${drift.name}@${version}`,
      });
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
    else if (name.startsWith("@flyck/") && app.optionalDependencies?.[name] === undefined)
      problems.push({
        message: `${name} is declared but not installed; run your package manager's install command.`,
        fix: `${manager} install`,
      });
  }
  for (const installed of installedIn(join(root, "node_modules"))) visit(installed);
  if (copies.size > 1)
    problems.push({
      message: `Multiple copies of flyck are installed: ${[...copies].map((path) => relative(root, path)).join(", ")}. Deduplicate flyck.`,
      fix: `${add} flyck@${version}, then ${manager} install`,
    });
  return problems;
}

/** Version and native-linking invariants of the app's installed dependency graph. */
export function doctorPackages(root: string): string[] {
  return packageProblems(root).map((problem) => problem.message);
}
