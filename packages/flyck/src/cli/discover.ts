import type { OwnedEntry } from "./owned";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import type { SetupOptions } from "./entries";
import type { LinkingPluginOptions } from "../plugin/linking";

export interface SetupResult {
  written: string[];
  notes: string[];
}
export interface SetupStep {
  name: string;
  after?: readonly string[];
  run(root: string, options: SetupOptions): SetupResult;
}
export interface CliCommand {
  name: string;
  description: string;
  run(root: string, argv: readonly string[]): number | Promise<number>;
}
/**
 * Something `flyck add <name> <argument>` creates in the app, such as `flyck add widget score`. The
 * package that owns it contributes the generator, so the form only works once that package is installed.
 */
export interface CliGenerator {
  name: string;
  /** The argument it takes, for the usage line, such as `<name>`. */
  argument: string;
  description: string;
  run(root: string, argument: string): SetupResult | Promise<SetupResult>;
}
/** What one `flyck prepare` step found: lines to print, errors that fail the command and files it wrote. */
export interface PrepareStepResult {
  lines: readonly string[];
  errors: readonly string[];
  written: readonly string[];
}
/** A step `flyck prepare` runs before `nitro-ui prepare`, such as syncing app.json `modules`. */
export interface PrepareStep {
  name: string;
  run(root: string, options: { check: boolean }): PrepareStepResult;
}
/** The module named by a package.json `flyck` field exports these contributions. */
export interface CliModule {
  prepare?: readonly PrepareStep[];
  commands?: readonly CliCommand[];
  /** What `flyck add <name> <argument>` creates. */
  generators?: readonly CliGenerator[];
  setup?: readonly SetupStep[];
  doctor?: readonly ((root: string, options: SetupOptions) => readonly string[])[];
  linking?: (root: string) => LinkingPluginOptions | undefined;
  defaultPlugin?: string | readonly [string, Record<string, unknown>];
  /** The generated blocks this package's setup writes, so setup can remove them once it is uninstalled. */
  generated?: (root: string) => readonly OwnedEntry[];
}
export interface DiscoveredModule {
  name: string;
  module: CliModule;
}
export interface PackageManifest {
  name?: string;
  version?: string;
  private?: boolean;
  packageManager?: string;
  flyck?: string;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}
export const readManifest = (folder: string): PackageManifest =>
  JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
export const directDependencies = (manifest: PackageManifest) => ({
  ...manifest.optionalDependencies,
  ...manifest.dependencies,
});

/** Resolve package metadata even when its exports hide package.json. */
export function packageFolder(root: string, name: string): string | undefined {
  if (!/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(name) || name === "." || name === "..")
    throw new Error(`Invalid package name: ${name}`);
  for (let folder = root; ; folder = dirname(folder)) {
    const candidate = join(folder, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return candidate;
    if (dirname(folder) === folder) return undefined;
  }
}

export async function discoverModules(root: string): Promise<DiscoveredModule[]> {
  const modules: DiscoveredModule[] = [];
  for (const name of Object.keys(directDependencies(readManifest(root))).sort()) {
    const folder = packageFolder(root, name);
    if (folder === undefined) continue;
    const declaration = readManifest(folder).flyck;
    if (declaration === undefined) continue;
    if (typeof declaration !== "string" || declaration.length === 0)
      throw new Error(`${name}: package.json flyck must name a CLI module.`);
    const require = createRequire(join(folder, "package.json"));
    const path = require.resolve(
      declaration.startsWith(".")
        ? declaration
        : declaration === name || declaration.startsWith(`${name}/`)
          ? declaration
          : `./${declaration}`,
    );
    const module = (await import(/* @vite-ignore */ pathToFileURL(path).href)) as CliModule;
    modules.push({ name, module });
  }
  return modules;
}

/** Core native linking includes the declarations of installed CLI packages. */
export function contributedLinking(
  root: string,
  base: LinkingPluginOptions | undefined,
  modules: readonly DiscoveredModule[],
): LinkingPluginOptions {
  const schemes = new Set(base?.schemes ?? []);
  const domains = new Set(base?.domains ?? []);
  for (const { module } of modules) {
    const contribution = module.linking?.(root);
    for (const scheme of contribution?.schemes ?? []) schemes.add(scheme);
    for (const domain of contribution?.domains ?? []) domains.add(domain);
  }
  return { schemes: [...schemes], domains: [...domains] };
}
