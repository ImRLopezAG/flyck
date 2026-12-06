// StyleX for Nitro UI, from the standalone @flyck/style package, with the app theme's colours as
// `var(--color-theme-*)` values.
import stylexPlugin, { type StylexPluginOptions } from "@flyck/style/plugin/stylex";
import { themePreamble } from "../theme/preamble";

export type { StylexPluginOptions };

export default function flyckStylex(
  context: Parameters<typeof stylexPlugin>[0],
  options: StylexPluginOptions = {},
): ReturnType<typeof stylexPlugin> {
  return stylexPlugin(context, { ...options, preamble: themePreamble("stylex") + (options.preamble ?? "") });
}
