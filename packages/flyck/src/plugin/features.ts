import type { Plugin } from "rolldown";
import { resolveConventions } from "./conventions";
import { flagsPlugin } from "./flags";
import { i18nEntryPlugin, readI18nEntry } from "./i18n/entry";
import type { RouterPluginOptions } from "./options";
import { contributeFooter, declareOptionKeys, type BuildContext } from "./registry";
import { tasksPlugin } from "./tasks";
import { telemetryPlugin } from "./telemetry";

/**
 * A feature still built into flyck. It registers with the build registry exactly as its own
 * package's bundler plugin will once the feature moves out, so the core lists none of them; each
 * entry leaves this list when its package is extracted.
 */
interface BuiltInFeature {
  packageName: string;
  /** Registers the feature's contributions and returns its bundler plugins. */
  register(context: BuildContext, options: RouterPluginOptions): Plugin[];
}

const builtInFeatures: readonly BuiltInFeature[] = [
  {
    packageName: "@flyck/auth",
    register(context) {
      // `__root`'s `auth` option types `context.auth` with no app `declare module`.
      contributeFooter(context, "@flyck/auth", () => ({
        imports: [`import type { RootAuth } from 'flyck'`],
        register: { auth: "RootAuth<typeof rootRouteImport>" },
      }));
      declareOptionKeys(context, "@flyck/auth", { routeOptions: ["biometric"], rootOptions: ["auth", "biometric"] });
      return [];
    },
  },
  {
    packageName: "@flyck/flags",
    register(context, options) {
      contributeFooter(context, "@flyck/flags", (tree) => {
        const file = resolveConventions(context.root, options).flagsEntry();
        if (file === undefined) return undefined;
        return { imports: [`import type flags from '${tree.importPath(file)}'`], register: { flags: "typeof flags" } };
      });
      declareOptionKeys(context, "@flyck/flags", {
        routeOptions: ["flag", "variant"],
        rootOptions: ["flags", "flag", "variant"],
      });
      return [flagsPlugin(context.root, options)];
    },
  },
  {
    packageName: "@flyck/i18n",
    register(context) {
      contributeFooter(context, "@flyck/i18n", () => {
        const locales = readI18nEntry(context.root)?.locales;
        if (locales === undefined) return undefined;
        return { register: { locales: `readonly [${locales.map((locale) => `'${locale}'`).join(", ")}]` } };
      });
      return [i18nEntryPlugin(context.root)];
    },
  },
  {
    packageName: "@flyck/permissions",
    register(context) {
      declareOptionKeys(context, "@flyck/permissions", {
        routeOptions: ["permissions", "permissionComponent"],
        rootOptions: ["permissions", "permissionComponent"],
      });
      return [];
    },
  },
  {
    packageName: "@flyck/tasks",
    register(context, options) {
      return [tasksPlugin(context.root, options)];
    },
  },
  {
    packageName: "@flyck/telemetry",
    register(context, options) {
      // No runtime extension claims `telemetry` yet, so declaring it here would reject the option.
      return [telemetryPlugin(context.root, resolveConventions(context.root, options).routesDirectory)];
    },
  },
  {
    packageName: "@flyck/ui",
    register(context) {
      // `toast.variant` reads its names and props from `__root`'s `toast` config.
      contributeFooter(context, "@flyck/ui", () => ({ register: { toastRoot: "typeof rootRouteImport" } }));
      declareOptionKeys(context, "@flyck/ui", { routeOptions: ["toast"], rootOptions: ["toast"] });
      return [];
    },
  },
];

/** Registers every built-in feature for this build and returns their bundler plugins. */
export function builtInFeaturePlugins(context: BuildContext, options: RouterPluginOptions): Plugin[] {
  return builtInFeatures.flatMap((feature) => feature.register(context, options));
}
