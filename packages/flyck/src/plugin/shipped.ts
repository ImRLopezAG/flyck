import { existsSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { Plugin } from "rolldown";
import type { BuildContext, InjectRegistrationOptions } from "./registry";

/**
 * The packages flyck ships with. Their bundler plugins run for every app with no app.json entry.
 * The last one listed registers first at runtime, since each injected import is prepended: ui
 * registers before style, as it did when both were built in.
 */
export const SHIPPED_PACKAGES = ["@flyck/style", "@flyck/ui"] as const;

type PackagePlugin = (context: BuildContext, options?: InjectRegistrationOptions) => Plugin[];

/** The installed package's folder, found the way Node finds `node_modules` packages, or undefined. */
function packageFolder(root: string, name: string): string | undefined {
  for (let folder = root; ; folder = dirname(folder)) {
    const candidate = join(folder, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return candidate;
    if (dirname(folder) === folder) return undefined;
  }
}

/**
 * Where a shipped package can be installed: above the app, as a hoisted install puts it, or above
 * the app's flyck's real folder, where a nested install (`flyck/node_modules`) or an isolated one
 * (pnpm's `.pnpm`, bun's `.bun` store, with flyck's dependencies beside it) puts it.
 */
function shippedPackageFolder(root: string, name: string): string | undefined {
  const hoisted = packageFolder(root, name);
  if (hoisted !== undefined) return hoisted;
  const flyck = packageFolder(root, "flyck");
  return flyck === undefined ? undefined : packageFolder(realpathSync(flyck), name);
}

type ExportTarget = string | { import?: ExportTarget; default?: ExportTarget; [condition: string]: unknown };

/** The file `./plugin` exports under the `import` (or `default`) condition, as an ESM bundler resolves it. */
function pluginEntry(folder: string): string | undefined {
  const manifest = JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as {
    exports?: Record<string, ExportTarget>;
  };
  let target: ExportTarget | undefined = manifest.exports?.["./plugin"];
  while (typeof target === "object" && target !== null) target = target.import ?? target.default;
  return typeof target === "string" ? join(folder, target) : undefined;
}

/**
 * Loads each shipped package's `/plugin` from the app, by name, so flyck never imports them. A
 * package the app lacks adds nothing here; `flyck doctor` reports it. One that is installed but
 * whose plugin can't load fails the build, since its controls and toasts would silently vanish.
 */
export function shippedPackagePlugins(context: BuildContext, options: InjectRegistrationOptions): Plugin[] {
  const require = createRequire(join(context.root, "package.json"));
  return SHIPPED_PACKAGES.flatMap((name) => {
    const folder = shippedPackageFolder(context.root, name);
    if (folder === undefined) return [];
    const path = pluginEntry(folder);
    if (path === undefined) throw new Error(`flyck: ${name} is installed but exports no ./plugin.`);
    const loaded = require(path) as { default?: PackagePlugin } | PackagePlugin;
    const factory = typeof loaded === "function" ? loaded : loaded.default;
    if (typeof factory !== "function") throw new Error(`flyck: ${name}/plugin has no default export.`);
    return factory(context, options);
  });
}
