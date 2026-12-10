/** The options of the `@flyck/share/plugin` entry in app.json. */
export interface SharePluginOptions {
  /**
   * Android: offer the app in other apps' share sheets for these MIME types, such as
   * `text/plain` and `image/*`. `flyck setup` adds the intent filters to the main activity.
   */
  receive?: { mimeTypes: string[] };
}

const MIME = /^(\*|[a-z0-9][a-z0-9!#$&^_.+-]*)\/(\*|[a-z0-9][a-z0-9!#$&^_.+-]*)$/i;

/** Checks the plugin's options, naming what is wrong. */
export function parseShareOptions(input: unknown): SharePluginOptions {
  if (input === undefined) return {};
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error("@flyck/share/plugin: options must be an object.");
  }
  const { receive, ...rest } = input as { receive?: unknown };
  const unknown = Object.keys(rest);
  if (unknown.length > 0) throw new Error(`@flyck/share/plugin: unknown option ${unknown.join(", ")}.`);
  if (receive === undefined) return {};
  const mimeTypes = (receive as { mimeTypes?: unknown } | null)?.mimeTypes;
  if (!Array.isArray(mimeTypes) || mimeTypes.length === 0) {
    throw new Error("@flyck/share/plugin: receive.mimeTypes must list at least one MIME type.");
  }
  for (const type of mimeTypes) {
    if (typeof type !== "string" || !MIME.test(type)) {
      throw new Error(`@flyck/share/plugin: ${JSON.stringify(type)} is not a MIME type such as "image/*".`);
    }
  }
  return { receive: { mimeTypes: [...new Set(mimeTypes as string[])] } };
}
