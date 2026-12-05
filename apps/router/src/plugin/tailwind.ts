// Tailwind v4 for Nitro UI, from the standalone @nitro-router/style package, with the app theme's colours
// as `theme-*` classes such as `bg-theme-primary`.
import tailwindPlugin, { type TailwindPluginOptions } from "@nitro-router/style/plugin/tailwind";
import { themePreamble } from "../theme/preamble";

export type { TailwindPluginOptions };

export default function nitroRouterTailwind(
  context: Parameters<typeof tailwindPlugin>[0],
  options: TailwindPluginOptions = {},
): ReturnType<typeof tailwindPlugin> {
  return tailwindPlugin(context, { ...options, preamble: themePreamble("tailwind") + (options.preamble ?? "") });
}
