import { randomUUID } from "node:crypto";
import { lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { packageFolder, readManifest } from "./discover";
import { check, type Check } from "./doctor-report";
import { isLockstepPackage } from "./lockstep";
import { findPackageManager } from "./package-manager";

const backupName = ".flyck-upgrade.json";
const usage = "Usage: flyck upgrade --to <exact-version> [--dry-run | --apply] | flyck upgrade --rollback";
const exact =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][A-Za-z0-9-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][A-Za-z0-9-]*))*)?$/;

function declarations(source: string) {
  const manifest = JSON.parse(source);
  const entries = [];
  for (const section of ["dependencies", "devDependencies", "optionalDependencies"]) {
    const deps = manifest[section];
    if (deps === undefined) continue;
    if (!deps || typeof deps !== "object" || Array.isArray(deps)) throw new Error(`Invalid ${section}`);
    for (const name of Object.keys(deps).sort()) {
      if (!isLockstepPackage(name)) continue;
      const spec: unknown = deps[name];
      if (typeof spec !== "string") throw new Error(`Invalid dependency ${name}`);
      entries.push({ section, name, spec });
    }
  }
  return { manifest, entries };
}

export function doctorUpgrade(root: string): Check[] {
  const { entries } = declarations(readFileSync(join(root, "package.json"), "utf8"));
  const core = entries.find(({ name }) => name === "flyck")?.spec;
  const checks: Check[] = [];
  for (const { name, spec, section } of entries) {
    if (!exact.test(spec)) continue;
    const folder = packageFolder(root, name);
    const installed = folder && readManifest(folder).version;
    if (core && exact.test(core) && spec !== core)
      checks.push(
        check(
          "versions.upgrade",
          "versions",
          "fail",
          `${section} pins ${name}@${spec} alongside flyck@${core}.`,
          `flyck upgrade --to ${core}`,
        ),
      );
    else if (installed !== spec && (folder !== undefined || section !== "optionalDependencies"))
      checks.push(
        check(
          "versions.upgrade",
          "versions",
          "fail",
          `${section} pins ${name}@${spec}, installed: ${installed ?? "missing"}.`,
          `${findPackageManager(root).name} install`,
        ),
      );
  }
  return checks;
}

function plan(source: string, target: string) {
  if (typeof target !== "string" || !exact.test(target)) throw new Error(usage);
  const { manifest, entries } = declarations(source);
  if (!entries.some(({ name }) => name === "flyck")) throw new Error("Declare flyck in package.json first.");
  let result = source;
  const diff = [];
  for (const { section, name, spec } of entries) {
    if (!exact.test(spec.replace(/^[~^]/, ""))) throw new Error(`Cannot safely upgrade ${name}@${spec}.`);
    if (spec === target) continue;
    // Keep formatting and unrelated fields byte-for-byte. Reject ambiguous matches.
    const key = JSON.stringify(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const matches = [...result.matchAll(new RegExp(`(${key}\\s*:\\s*)"[^"]*"`, "g"))];
    if (matches.length !== 1) throw new Error(`Ambiguous package.json entry for ${name}.`);
    const match = matches[0]!;
    result =
      result.slice(0, match.index) + match[1] + JSON.stringify(target) + result.slice(match.index! + match[0].length);
    manifest[section][name] = target;
    diff.push(`@@ ${section} @@\n- "${name}": "${spec}"\n+ "${name}": "${target}"`);
  }
  if (JSON.stringify(JSON.parse(result)) !== JSON.stringify(manifest)) throw new Error("Unsafe package.json edit.");
  return { result, diff };
}

function readFile(path: string) {
  if (!lstatSync(path).isFile()) throw new Error(`Expected a regular file: ${path}`);
  return readFileSync(path, "utf8");
}

function replace(path: string, expected: string, next: string) {
  const temp = path + "." + randomUUID();
  writeFileSync(temp, next, { flag: "wx", mode: lstatSync(path).mode });
  try {
    if (readFile(path) !== expected) throw new Error("package.json changed. Refusing to overwrite edits.");
    renameSync(temp, path);
  } catch (error) {
    unlinkSync(temp);
    throw error;
  }
}

export function upgrade(root: string, args: readonly string[]): number {
  const path = join(root, "package.json");
  const backup = join(root, backupName);
  if (args.length === 1 && ["--help", "-h"].includes(args[0]!)) {
    console.log(usage);
    return 0;
  }
  if (args.length === 1 && args[0] === "--rollback") {
    const { source, target } = JSON.parse(readFile(backup));
    if (typeof source !== "string") throw new Error("Invalid upgrade backup.");
    replace(path, plan(source, target).result, source);
    unlinkSync(backup);
    console.log("Restored package.json. Reinstall dependencies and run flyck doctor.");
    return 0;
  }
  const [option, target, mode = "--dry-run"] = args;
  if (args.length > 3 || option !== "--to" || !target || (mode !== "--dry-run" && mode !== "--apply"))
    throw new Error(usage);
  const source = readFile(path);
  const { result, diff } = plan(source, target);
  if (!diff.length) {
    console.log("No package.json changes.");
    return 0;
  }
  console.log(["--- a/package.json", "+++ b/package.json", ...diff].join("\n"));
  if (mode === "--apply") {
    writeFileSync(backup, JSON.stringify({ source, target }), { flag: "wx", mode: 0o600 });
    try {
      replace(path, source, result);
    } catch (error) {
      unlinkSync(backup);
      throw error;
    }
    console.log(
      `Saved ${backupName}. Run ${findPackageManager(root).name} install and flyck doctor. Undo with flyck upgrade --rollback.`,
    );
  } else console.log("Dry run. Repeat with --apply to write package.json.");
  return 0;
}
