import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { applySplash } from "../cli-kit/apply";
import { discoverModules, packageFolder, readManifest, type SetupResult } from "./discover";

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
  const result = spawnSync(manager, ["install"], { cwd: root, stdio: "inherit" });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) throw new Error(`${manager} install failed (${result.status ?? result.signal}).`);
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
    dependencies[name] = version;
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
  const installed = packageFolder(root, name);
  const needsInstall =
    installed === undefined || readManifest(installed).version !== version || manifest.dependencies?.[name] !== version;
  const written = applySplash(root, [
    {
      path: join(root, "package.json"),
      text: `${JSON.stringify({ ...manifest, dependencies: { ...manifest.dependencies, [name]: version } }, null, 2)}\n`,
    },
  ]);
  if (needsInstall) await Promise.resolve((hooks.install ?? installDependencies)(root));
  const discovered = (await discoverModules(root)).find((entry) => entry.name === name);
  if (discovered === undefined) throw new Error(`${name} has no flyck CLI declaration after installation.`);
  const plugin = discovered.module.defaultPlugin;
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
