// Tailwind v4 for Flyck apps, with the app theme's colours as `theme-*` classes such as
// `bg-theme-primary`.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { readRouterPluginEntry, readSrcDirectory, resolveConventions, themePreamble } from "flyck/plugin";
import tailwindPlugin, { type TailwindPluginOptions } from "../tailwind/plugin";

export type { TailwindPluginOptions };

/**
 * The app's global stylesheet: `global.css` in the routes folder, beside the routes it styles
 * (`src/app/global.css` in the reference layout), or `src/global.css`, where it used to live.
 */
export function defaultStylesheet(root: string): string {
  const entry = readRouterPluginEntry(root) ?? {};
  const named = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);
  const paths = resolveConventions(root, {
    srcDirectory: named(entry.srcDirectory),
    routesDirectory: named(entry.routesDirectory),
  });
  const beside = join(paths.routesDirectory, "global.css");
  const legacy = join(paths.srcDirectory, "global.css");
  return !existsSync(beside) && existsSync(legacy) ? legacy : beside;
}

export default function flyckTailwind(
  context: Parameters<typeof tailwindPlugin>[0],
  options: TailwindPluginOptions = {},
): ReturnType<typeof tailwindPlugin> {
  const css =
    options.css === undefined
      ? defaultStylesheet(context.root)
      : // `css` resolves from flyck/plugin's srcDirectory.
        resolve(readSrcDirectory(context.root), options.css);
  return tailwindPlugin(context, { ...options, css, preamble: themePreamble("tailwind") + (options.preamble ?? "") });
}
