import { parseShareOptions } from "./options";

export { parseShareOptions, type SharePluginOptions } from "./options";

/**
 * `@flyck/share/plugin`: checks its options at build time. Its native part is written by
 * `flyck setup`: the file provider, and with `receive` the share intent filters.
 */
export default function plugin(_context: unknown, options?: unknown) {
  parseShareOptions(options);
  return { name: "flyck:share" };
}
