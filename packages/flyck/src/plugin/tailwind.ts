// Tailwind v4 for Nitro UI, from the standalone @flyck/style package, with the app theme's colours
// as `theme-*` classes such as `bg-theme-primary`.
import tailwindPlugin, { type TailwindPluginOptions } from "@flyck/style/plugin/tailwind";
import { themePreamble } from "../theme/preamble";
import { resolve } from "node:path";
import { readSrcDirectory } from "./conventions";

export type { TailwindPluginOptions };

export default function flyckTailwind(
  context: Parameters<typeof tailwindPlugin>[0],
  options: TailwindPluginOptions = {},
): ReturnType<typeof tailwindPlugin> {
  // `css` resolves from flyck/plugin's srcDirectory.
  const css = resolve(readSrcDirectory(context.root), options.css ?? "global.css");
  return tailwindPlugin(context, { ...options, css, preamble: themePreamble("tailwind") + (options.preamble ?? "") });
}
