import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { expect, it } from "vite-plus/test";

// Published packages must type-check and load against stock Nitro UI from npm. Our `patches/` exist
// only for the demo apps, so no published source may import, by name, something a patch adds to a
// Nitro UI package: stock doesn't export it. Patched features are reached through capability probes.
const repo = join(import.meta.dirname, "../../../..");

function patchAddedNames(): Map<string, Set<string>> {
  const added = new Map<string, Set<string>>();
  const patches = join(repo, "patches");
  for (const file of readdirSync(patches)) {
    if (!file.startsWith("nitro-ui-") || !file.endsWith(".patch")) continue;
    const pkg = basename(file).split("@")[0]!;
    const names = added.get(pkg) ?? new Set<string>();
    for (const line of readFileSync(join(patches, file), "utf8").split("\n")) {
      const match = /^\+\s*export\s+(?:declare\s+)?(?:type|interface|function|const|class|enum)\s+(\w+)/.exec(line);
      if (match) names.add(match[1]!);
    }
    added.set(pkg, names);
  }
  return added;
}

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      if (entry !== "node_modules" && entry !== "__fixtures__") files.push(...sourceFiles(path));
    } else if (/\.tsx?$/.test(entry) && !/\.test(-d)?\.tsx?$/.test(entry)) {
      files.push(path);
    }
  }
  return files;
}

it("no published source imports or re-exports a name only our Nitro UI patches add", () => {
  const added = patchAddedNames();
  const offenders: string[] = [];
  const packages = join(repo, "packages");
  for (const pkg of readdirSync(packages)) {
    const src = join(packages, pkg, "src");
    if (pkg === "examples" || !statSync(join(packages, pkg)).isDirectory()) continue;
    let files: string[];
    try {
      files = sourceFiles(src);
    } catch {
      continue;
    }
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      const clause = /(?:import|export)\s+(?:type\s+)?\{([^}]*)\}\s+from\s+["'](nitro-ui-[\w-]+)["']/g;
      for (const match of text.matchAll(clause)) {
        const patchNames = added.get(match[2]!);
        if (!patchNames) continue;
        for (const raw of match[1]!.split(",")) {
          const name = raw
            .trim()
            .replace(/^type\s+/, "")
            .split(/\s+as\s+/)[0]!
            .trim();
          if (name && patchNames.has(name)) offenders.push(`${relative(repo, file)}: ${name} from ${match[2]}`);
        }
      }
    }
  }
  expect(offenders).toEqual([]);
});
