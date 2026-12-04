import type { Plugin } from "rolldown";
import { devtoolsPlugin, type DevtoolsPluginContext } from "./devtools";

export interface NitroRouterPluginOptions {
  /** Serves the devtools panel during development. */
  devtools?: boolean | { port?: number };
}

/** The `nitro-router/plugin` bundler plugin, listed in app.json's `bundler.plugins`. */
export default function nitroRouter(context: DevtoolsPluginContext, options?: NitroRouterPluginOptions): Plugin[] {
  const devtools = options?.devtools;
  return devtools ? [devtoolsPlugin(context, devtools === true ? {} : devtools)] : [];
}
