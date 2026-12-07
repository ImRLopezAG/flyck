import type { Plugin } from "rolldown";
import type { RouterPluginOptions } from "./options";
import type { BuildContext } from "./registry";

/**
 * A feature still built into flyck. It registers with the build registry exactly as its own
 * package's bundler plugin will once the feature moves out, so the core lists none of them; each
 * entry leaves this list when its package is extracted. Every feature has moved out, so it is empty.
 */
interface BuiltInFeature {
  packageName: string;
  /** Registers the feature's contributions and returns its bundler plugins. */
  register(context: BuildContext, options: RouterPluginOptions): Plugin[];
}

const builtInFeatures: readonly BuiltInFeature[] = [];

/** Registers every built-in feature for this build and returns their bundler plugins. */
export function builtInFeaturePlugins(context: BuildContext, options: RouterPluginOptions): Plugin[] {
  return builtInFeatures.flatMap((feature) => feature.register(context, options));
}
