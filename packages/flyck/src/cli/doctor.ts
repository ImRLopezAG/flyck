import { realpathSync } from "node:fs";
import { relative } from "node:path";
import { directDependencies, packageFolder, readManifest } from "./discover";

/** Version and native-linking invariants of the app's installed dependency graph. */
export function doctorPackages(root: string): string[] {
  const problems: string[] = [];
  const app = readManifest(root);
  const core = packageFolder(root, "flyck");
  if (core === undefined) return ["flyck is not installed."];
  const version = readManifest(core).version;
  for (const name of ["@flyck/ui", "@flyck/style"]) {
    if (app.dependencies?.[name] === undefined) problems.push(`${name} must be a direct dependency; run flyck setup.`);
  }
  const visited = new Set<string>();
  const copies = new Set<string>();
  const visit = (folder: string) => {
    const real = realpathSync(folder);
    if (visited.has(real)) return;
    visited.add(real);
    const manifest = readManifest(folder);
    if (manifest.name === "flyck") copies.add(real);
    if (manifest.name?.startsWith("@flyck/") && manifest.version !== version) {
      problems.push(
        `${manifest.name} has version ${manifest.version}; flyck has version ${version}. Install matching versions.`,
      );
    }
    for (const name of Object.keys(directDependencies(manifest))) {
      const dependency = packageFolder(folder, name);
      if (dependency !== undefined) visit(dependency);
    }
  };
  visit(core);
  for (const name of Object.keys(directDependencies(app))) {
    const folder = packageFolder(root, name);
    if (folder !== undefined) visit(folder);
    else if (name.startsWith("@flyck/"))
      problems.push(`${name} is declared but not installed; run your package manager's install command.`);
  }
  if (copies.size > 1)
    problems.push(
      `Multiple copies of flyck are installed: ${[...copies].map((path) => relative(root, path)).join(", ")}. Deduplicate flyck.`,
    );
  return problems;
}
