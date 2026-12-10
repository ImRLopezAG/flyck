import { parseUpdatesOptions } from "./options";

export { parseUpdatesOptions, type UpdatesPluginOptions } from "./options";

/**
 * `@flyck/updates/plugin`: checks its options at build time. `flyck setup` writes them into
 * Info.plist and AndroidManifest.xml, where the native side reads them before any JavaScript runs.
 */
export default function plugin(_context: unknown, options?: unknown) {
  parseUpdatesOptions(options);
  return { name: "flyck:updates" };
}
