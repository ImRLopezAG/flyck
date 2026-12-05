// StyleX for Nitro UI, from the standalone @nitro-router/style package, with the app theme's colours as
// `var(--color-theme-*)` values.
import stylexPlugin, { type StylexPluginOptions } from "@nitro-router/style/plugin/stylex";
import { themePreamble } from "../theme/preamble";

export type { StylexPluginOptions };

export default function nitroRouterStylex(
  context: Parameters<typeof stylexPlugin>[0],
  options: StylexPluginOptions = {},
): ReturnType<typeof stylexPlugin> {
  return stylexPlugin(context, { ...options, preamble: themePreamble("stylex") + (options.preamble ?? "") });
}
