import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { applySplash } from "../cli-kit/apply";
import {
  discoverModules,
  packageFolder,
  readManifest,
  type DiscoveredModule,
  type PackageManifest,
  type SetupResult,
} from "./discover";

export function installDependencies(root: string): void {
  const declared = readManifest(root).packageManager?.split("@")[0];
  const manager =
    declared ??
    (existsSync(join(root, "pnpm-lock.yaml"))
      ? "pnpm"
      : existsSync(join(root, "yarn.lock"))
        ? "yarn"
        : existsSync(join(root, "package-lock.json"))
          ? "npm"
          : "bun");
  if (!["bun", "npm", "pnpm", "yarn"].includes(manager)) throw new Error(`Unsupported package manager: ${manager}`);
  // On Windows the package managers are .cmd shims, which only a shell runs.
  const result = spawnSync(manager, ["install"], { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) throw new Error(`${manager} install failed (${result.status ?? result.signal}).`);
}

/** Member folder patterns of the nearest enclosing workspace, or undefined outside one. */
function workspacePatterns(root: string): { top: string; patterns: string[] } | undefined {
  for (let folder = dirname(root); ; folder = dirname(folder)) {
    const manifest = join(folder, "package.json");
    if (existsSync(manifest)) {
      const workspaces = (JSON.parse(readFileSync(manifest, "utf8")) as { workspaces?: unknown }).workspaces;
      const patterns = Array.isArray(workspaces)
        ? workspaces
        : (workspaces as { packages?: unknown } | undefined)?.packages;
      if (Array.isArray(patterns)) return { top: folder, patterns: patterns.filter((p) => typeof p === "string") };
    }
    const pnpm = join(folder, "pnpm-workspace.yaml");
    if (existsSync(pnpm)) {
      const patterns = [...readFileSync(pnpm, "utf8").matchAll(/^\s*-\s*["']?([^"'\s#]+)["']?/gm)].map((m) => m[1]!);
      return { top: folder, patterns };
    }
    if (dirname(folder) === folder) return undefined;
  }
}

/** The version of `name` as a member of the enclosing workspace, or undefined if the workspace lacks it. */
function workspaceMemberVersion(root: string, name: string): string | undefined {
  const workspace = workspacePatterns(root);
  if (workspace === undefined) return undefined;
  for (const pattern of workspace.patterns) {
    if (pattern.startsWith("!")) continue;
    const folders = pattern.endsWith("/*")
      ? (() => {
          const parent = join(workspace.top, pattern.slice(0, -2));
          return existsSync(parent) ? readdirSync(parent).map((entry) => join(parent, entry)) : [];
        })()
      : pattern.includes("*")
        ? []
        : [join(workspace.top, pattern)];
    for (const folder of folders) {
      if (!existsSync(join(folder, "package.json"))) continue;
      const manifest = readManifest(folder);
      if (manifest.name === name) return manifest.version ?? "";
    }
  }
  return undefined;
}

/**
 * The dependency range for a Flyck package at the core's `version`. An app that takes flyck from its
 * workspace takes the package from there too, but only when the workspace contains it at the same version;
 * otherwise the package comes from the registry at the exact core version.
 */
function featureRange(root: string, manifest: PackageManifest, name: string, version: string): string {
  if (manifest.dependencies?.flyck?.startsWith("workspace:") !== true) return version;
  const local = workspaceMemberVersion(root, name);
  if (local === undefined) return version;
  if (local !== version)
    throw new Error(
      `${name} in this workspace is version ${local || "(none)"}, but flyck is ${version}. Align their versions first.`,
    );
  return "workspace:*";
}

/** Promote the native UI/style packages to direct dependencies, as Nitro UI linking requires. */
export function ensureNativeDependencies(root: string): string[] {
  const manifest = readManifest(root);
  const core = packageFolder(root, "flyck");
  const dependencies = { ...manifest.dependencies };
  let changed = false;
  for (const name of ["@flyck/ui", "@flyck/style"]) {
    if (dependencies[name] !== undefined) continue;
    const folder =
      packageFolder(root, name) ?? (core === undefined ? undefined : packageFolder(realpathSync(core), name));
    // During extraction UI may not exist yet. Once installed transitively, promote it.
    if (folder === undefined) continue;
    const version = readManifest(folder).version;
    if (version === undefined) throw new Error(`${name} has no package version.`);
    const coreVersion = core === undefined ? undefined : readManifest(core).version;
    if (coreVersion !== undefined && version !== coreVersion)
      throw new Error(`${name} is version ${version}, but flyck is ${coreVersion}. Align their versions first.`);
    dependencies[name] = featureRange(root, manifest, name, version);
    changed = true;
  }
  return changed
    ? applySplash(root, [
        { path: join(root, "package.json"), text: `${JSON.stringify({ ...manifest, dependencies }, null, 2)}\n` },
      ])
    : [];
}

interface AddHooks {
  install?: (root: string) => void | Promise<void>;
  setup: () => SetupResult | Promise<SetupResult>;
  log?: (message: string) => void;
}

export async function addFeature(root: string, feature: string, hooks: AddHooks): Promise<SetupResult> {
  const name = feature.startsWith("@flyck/") ? feature : `@flyck/${feature}`;
  if (!/^@flyck\/[a-z0-9][a-z0-9-]*$/.test(name))
    throw new Error("flyck add needs a feature name, such as notifications.");
  const core = packageFolder(root, "flyck");
  const version = core === undefined ? undefined : readManifest(core).version;
  if (version === undefined) throw new Error("Install flyck before adding features.");
  const manifest = readManifest(root);
  const originalManifest = readFileSync(join(root, "package.json"), "utf8");
  const range = featureRange(root, manifest, name, version);
  const installed = packageFolder(root, name);
  const needsInstall =
    installed === undefined || readManifest(installed).version !== version || manifest.dependencies?.[name] !== range;
  const written = applySplash(root, [
    {
      path: join(root, "package.json"),
      text: `${JSON.stringify({ ...manifest, dependencies: { ...manifest.dependencies, [name]: range } }, null, 2)}\n`,
    },
  ]);
  if (needsInstall) {
    try {
      await Promise.resolve((hooks.install ?? installDependencies)(root));
    } catch (error) {
      // A failed install, as for a misspelt name, mustn't leave the dependency behind to break the next one.
      writeFileSync(join(root, "package.json"), originalManifest);
      throw error;
    }
  }
  // Read the copy the app itself resolves, and check it is the version the core needs.
  const folder = packageFolder(root, name);
  if (folder === undefined) throw new Error(`${name} is not installed after installation.`);
  const installedVersion = readManifest(folder).version;
  if (installedVersion !== version)
    throw new Error(
      `${name} resolved to version ${installedVersion ?? "(none)"} after installation, but flyck is ${version}.`,
    );
  // A package without a CLI declaration (forms, devtools) needs only its dependency.
  const discovered = (await discoverModules(root)).find((entry) => entry.name === name);
  const plugin = discovered?.module.defaultPlugin;
  const log = hooks.log ?? console.log;
  if (plugin !== undefined) {
    if (name === "@flyck/telemetry") {
      log(
        `Native crash reporting starts before consent UI. To enable it, add ${JSON.stringify(plugin)} to app.json bundler.plugins yourself.`,
      );
    } else {
      const path = join(root, "app.json");
      const app = JSON.parse(readFileSync(path, "utf8")) as { bundler?: { plugins?: unknown[] } };
      const plugins = app.bundler?.plugins ?? [];
      const pluginName = typeof plugin === "string" ? plugin : plugin[0];
      if (!plugins.some((entry) => (Array.isArray(entry) ? entry[0] : entry) === pluginName)) {
        written.push(
          ...applySplash(root, [
            {
              path,
              text: `${JSON.stringify({ ...app, bundler: { ...app.bundler, plugins: [...plugins, plugin] } }, null, 2)}\n`,
            },
          ]),
        );
      }
    }
  }
  const result = await hooks.setup();
  log(`flyck add: ${name}@${version} is installed and setup is complete.`);
  return { written: [...new Set([...written, ...result.written])], notes: result.notes };
}

/** The package that contributes each generator, for the error when it is not installed. */
const generatorPackages: Readonly<Record<string, string>> = { widget: "@flyck/activity" };

/** `flyck add <name> <argument>`: runs the generator an installed package contributes. */
export async function runGenerator(
  root: string,
  name: string,
  argument: string,
  modules: readonly DiscoveredModule[],
): Promise<SetupResult> {
  const matches = modules.flatMap(({ module }) => (module.generators ?? []).filter((entry) => entry.name === name));
  if (matches.length > 1) throw new Error(`More than one installed package adds "${name}".`);
  const generator = matches[0];
  if (generator === undefined) {
    const owner = generatorPackages[name];
    throw new Error(
      owner === undefined
        ? `No installed package adds "${name}". Usage: flyck add <feature> | flyck add <kind> <name>`
        : `flyck add ${name} needs ${owner}. Run \`flyck add ${owner.replace("@flyck/", "")}\` first.`,
    );
  }
  return generator.run(root, argument);
}
