import { createRequire } from "node:module";
import { join } from "node:path";
import type { Plugin } from "rolldown";
import type { BuildContext, InjectRegistrationOptions } from "./registry";

/**
 * The packages flyck ships with. Their bundler plugins run for every app with no app.json entry.
 * The last one listed registers first at runtime, since each injected import is prepended: ui
 * registers before style, as it did when both were built in.
 */
export const SHIPPED_PACKAGES = ["@flyck/style", "@flyck/ui"] as const;

type PackagePlugin = (context: BuildContext, options?: InjectRegistrationOptions) => Plugin[];

/**
 * Loads each shipped package's `/plugin` from the app, by name, so flyck never imports them. A
 * package the app lacks adds nothing here; `flyck doctor` reports it.
 */
export function shippedPackagePlugins(context: BuildContext, options: InjectRegistrationOptions): Plugin[] {
  const require = createRequire(join(context.root, "package.json"));
  return SHIPPED_PACKAGES.flatMap((name) => {
    let path: string;
    try {
      path = require.resolve(`${name}/plugin`);
    } catch {
      return [];
    }
    const loaded = require(path) as { default?: PackagePlugin } | PackagePlugin;
    const factory = typeof loaded === "function" ? loaded : loaded.default;
    if (typeof factory !== "function") throw new Error(`flyck: ${name}/plugin has no default export.`);
    return factory(context, options);
  });
}
