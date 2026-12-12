import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { check, type Check } from "./doctor-report";
import { packageProblems } from "./doctor";
import { directDependencies, packageFolder, readManifest } from "./discover";
import { findPackageManager, managerCommands } from "./package-manager";
import { satisfies } from "./semver";

/** Nitro UI's framework packages, which ship together at one version. */
const NITRO_UI_FRAMEWORK = new Set([
  "nitro-hermes",
  "nitro-networking",
  "nitro-ui-cli",
  "nitro-ui-bundler",
  "nitro-ui-core",
  "nitro-ui-dev",
  "nitro-ui-harness",
  "nitro-ui-layout",
  "nitro-ui-navigation",
  "nitro-ui-renderer",
  "nitro-ui-runtime",
]);
const isNitroUI = (name: string) => NITRO_UI_FRAMEWORK.has(name) || name.startsWith("nitro-ui-");

function readJson<T>(path: string): T | undefined {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return undefined;
  }
}

const version = (folder: string | undefined) => (folder === undefined ? undefined : readManifest(folder).version);

/** flyck and @flyck/* on one version, and one copy of flyck. */
export function doctorLockstep(root: string): Check[] {
  const problems = packageProblems(root);
  if (problems.length > 0)
    return problems.map((problem) => check("versions.flyck", "versions", "fail", problem.message, problem.fix));
  const core = packageFolder(root, "flyck")!;
  return [
    check(
      "versions.flyck",
      "versions",
      "pass",
      `flyck ${version(core)} and every installed @flyck/* package share one version, with one copy of flyck.`,
    ),
  ];
}

/**
 * Nitro UI packages on one version, and every exact peer flyck declares (Nitro UI, nitro-core,
 * React, React Navigation) installed at that version.
 */
export function doctorNitroVersions(root: string): Check[] {
  const checks: Check[] = [];
  const { add } = managerCommands(findPackageManager(root).name);
  const app = readManifest(root);
  const declared = directDependencies(app);
  const core = packageFolder(root, "flyck");
  const coreReal = core === undefined ? undefined : realpathSync(core);
  const resolveFor = (name: string) =>
    packageFolder(root, name) ?? (coreReal === undefined ? undefined : packageFolder(coreReal, name));

  // flyck's exact peers.
  if (core !== undefined) {
    const manifest = readJson<{
      version?: string;
      peerDependencies?: Record<string, string>;
      peerDependenciesMeta?: Record<string, { optional?: boolean }>;
    }>(join(core, "package.json"));
    const drift: { name: string; installed: string | undefined; wanted: string }[] = [];
    for (const [name, wanted] of Object.entries(manifest?.peerDependencies ?? {})) {
      const installed = version(resolveFor(name));
      if (installed === undefined && manifest?.peerDependenciesMeta?.[name]?.optional) continue;
      if (installed === undefined || !satisfies(installed, wanted)) drift.push({ name, installed, wanted });
    }
    for (const entry of drift)
      checks.push(
        check(
          "versions.peers",
          "versions",
          "fail",
          entry.installed === undefined
            ? `${entry.name} isn't installed; flyck ${manifest?.version} needs ${entry.name}@${entry.wanted}.`
            : `${entry.name} ${entry.installed} is installed; flyck ${manifest?.version} is built against ${entry.name}@${entry.wanted}.`,
          `${add} ${entry.name}@${entry.wanted.replace(/^[\^~=]/, "")}`,
        ),
      );
    if (drift.length === 0 && manifest?.peerDependencies !== undefined)
      checks.push(
        check(
          "versions.peers",
          "versions",
          "pass",
          `Every peer flyck ${manifest.version} pins is installed at its version (${Object.keys(manifest.peerDependencies).length} packages).`,
        ),
      );
  }

  // Nitro UI's own packages: the app's, then those nitro-ui-cli brings.
  const installed = new Map<string, string>();
  const collect = (name: string, folder: string | undefined) => {
    const found = version(folder);
    if (found !== undefined && !installed.has(name)) installed.set(name, found);
  };
  for (const name of Object.keys(declared).filter(isNitroUI)) collect(name, packageFolder(root, name));
  const cli = packageFolder(root, "nitro-ui-cli");
  if (cli !== undefined) {
    const cliReal = realpathSync(cli);
    for (const name of Object.keys(directDependencies(readManifest(cliReal))).filter(isNitroUI))
      collect(name, packageFolder(cliReal, name));
    const runtime = packageFolder(cliReal, "nitro-ui-runtime");
    if (runtime !== undefined) collect("nitro-ui-runtime", runtime);
  }
  if (installed.size === 0) return checks;
  const reference = installed.get("nitro-ui-cli") ?? installed.get("nitro-ui-core") ?? [...installed.values()][0]!;
  const mismatched = [...installed].filter(([, found]) => found !== reference);
  for (const [name, found] of mismatched)
    checks.push(
      check(
        "versions.nitro-ui",
        "versions",
        "fail",
        `${name} is ${found}, but ${installed.has("nitro-ui-cli") ? "nitro-ui-cli" : "nitro-ui-core"} is ${reference}; Nitro UI's packages must share one version.`,
        name in declared ? `${add} ${name}@${reference}` : `${add} nitro-ui-cli@${reference}, then reinstall`,
      ),
    );
  if (mismatched.length === 0)
    checks.push(
      check(
        "versions.nitro-ui",
        "versions",
        "pass",
        `Nitro UI's ${installed.size} installed packages share version ${reference}.`,
      ),
    );
  return checks;
}

interface Patch {
  key: string;
  name: string;
  version: string | undefined;
  file: string;
}

/** The nearest package.json from the app up with patchedDependencies (bun) or pnpm.patchedDependencies. */
export function findPatches(root: string): { top: string; patches: Patch[] } | undefined {
  for (let folder = root; ; folder = dirname(folder)) {
    const manifest = readJson<{
      patchedDependencies?: Record<string, string>;
      pnpm?: { patchedDependencies?: Record<string, string> };
    }>(join(folder, "package.json"));
    const entries = manifest?.patchedDependencies ?? manifest?.pnpm?.patchedDependencies;
    if (entries !== undefined) {
      const patches = Object.entries(entries).map(([key, file]) => {
        const at = key.lastIndexOf("@");
        return at > 0
          ? { key, name: key.slice(0, at), version: key.slice(at + 1), file: join(folder, file) }
          : { key, name: key, version: undefined, file: join(folder, file) };
      });
      return { top: folder, patches };
    }
    if (dirname(folder) === folder) return undefined;
  }
}

/** Every installed copy of a package: the ones the app and workspace resolve, and those in a bun or pnpm store. */
function installedCopies(root: string, top: string, name: string): { folder: string; version: string }[] {
  const folders = new Set<string>();
  for (const from of [root, top]) {
    const folder = packageFolder(from, name);
    if (folder !== undefined) folders.add(realpathSync(folder));
  }
  const prefix = `${name.replace("/", "+")}@`;
  for (const store of [".bun", ".pnpm"]) {
    const directory = join(top, "node_modules", store);
    if (!existsSync(directory)) continue;
    for (const entry of readdirSync(directory)) {
      if (!entry.startsWith(prefix)) continue;
      const folder = join(directory, entry, "node_modules", name);
      if (existsSync(join(folder, "package.json"))) folders.add(realpathSync(folder));
    }
  }
  return [...folders].flatMap((folder) => {
    const found = version(folder);
    return found === undefined ? [] : [{ folder, version: found }];
  });
}

/** The lines each file in a unified diff adds, keyed by the path the diff writes. */
export function addedLines(patch: string): Map<string, string[]> {
  const files = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const line of patch.split("\n")) {
    if (line.startsWith("+++ ")) {
      const path = line.slice(4).trim();
      current = path === "/dev/null" ? undefined : [];
      if (current !== undefined) files.set(path.replace(/^b\//, ""), current);
      continue;
    }
    if (line.startsWith("--- ") || line.startsWith("diff ")) continue;
    if (current !== undefined && line.startsWith("+")) {
      const text = line.slice(1).trim();
      if (text !== "") current.push(text);
    }
  }
  return files;
}

/** Files of a copy that lack lines the patch adds, so the patch isn't applied to it. */
export function unappliedFiles(folder: string, patch: string): string[] {
  const unapplied: string[] = [];
  for (const [path, lines] of addedLines(patch)) {
    let contents: Set<string>;
    try {
      contents = new Set(
        readFileSync(join(folder, path), "utf8")
          .split("\n")
          .map((line) => line.trim()),
      );
    } catch {
      unapplied.push(path);
      continue;
    }
    if (lines.some((line) => !contents.has(line))) unapplied.push(path);
  }
  return unapplied;
}

/** Each patchedDependencies entry targets an installed version and is applied to it. */
export function doctorPatches(root: string): Check[] {
  const found = findPatches(root);
  if (found === undefined || found.patches.length === 0) return [];
  const manager = findPackageManager(root).name;
  const checks: Check[] = [];
  let matched = 0;
  for (const patch of found.patches) {
    const shown = relative(root, patch.file);
    if (!existsSync(patch.file)) {
      checks.push(
        check(
          "versions.patches",
          "versions",
          "fail",
          `${patch.key}'s patch file ${shown} doesn't exist.`,
          `Restore ${shown} or remove "${patch.key}" from patchedDependencies`,
        ),
      );
      continue;
    }
    const copies = installedCopies(root, found.top, patch.name);
    if (copies.length === 0) {
      matched++;
      continue;
    }
    const targets = patch.version === undefined ? copies : copies.filter((copy) => copy.version === patch.version);
    if (targets.length === 0) {
      const versions = [...new Set(copies.map((copy) => copy.version))].join(", ");
      const latest = copies[0]!.version;
      checks.push(
        check(
          "versions.patches",
          "versions",
          "fail",
          `patchedDependencies "${patch.key}" no longer matches: ${patch.name} ${versions} is installed, so ${shown} isn't applied.`,
          manager === "pnpm"
            ? `pnpm patch ${patch.name}@${latest}, redo the edits, then pnpm patch-commit <the folder it prints>`
            : `bun patch ${patch.name}@${latest}, redo the edits, then bun patch --commit node_modules/${patch.name}`,
        ),
      );
      continue;
    }
    const text = readFileSync(patch.file, "utf8");
    const unapplied = targets.flatMap((copy) => unappliedFiles(copy.folder, text));
    if (unapplied.length > 0)
      checks.push(
        check(
          "versions.patches",
          "versions",
          "fail",
          `${shown} isn't applied to the installed ${patch.name}@${targets[0]!.version} (${[...new Set(unapplied)].join(", ")} lacks its changes).`,
          `rm -rf node_modules && ${manager} install`,
        ),
      );
    else matched++;
  }
  if (matched === found.patches.length)
    checks.push(
      check(
        "versions.patches",
        "versions",
        "pass",
        `${matched} patchedDependencies match their installed versions and are applied.`,
      ),
    );
  return checks;
}
