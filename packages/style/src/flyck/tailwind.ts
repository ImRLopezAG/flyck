// Tailwind v4 for Flyck apps, with the app theme's colours as `theme-*` classes such as
// `bg-theme-primary`.
import { resolve } from "node:path";
import { readSrcDirectory, themePreamble } from "flyck/plugin";
import tailwindPlugin, { type TailwindPluginOptions } from "../tailwind/plugin";

export type { TailwindPluginOptions };

export default function flyckTailwind(
  context: Parameters<typeof tailwindPlugin>[0],
  options: TailwindPluginOptions = {},
): ReturnType<typeof tailwindPlugin> {
  // `css` resolves from flyck/plugin's srcDirectory.
  const css = resolve(readSrcDirectory(context.root), options.css ?? "global.css");
  return tailwindPlugin(context, { ...options, css, preamble: themePreamble("tailwind") + (options.preamble ?? "") });
}
