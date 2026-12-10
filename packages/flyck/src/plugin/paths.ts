import { relative, resolve } from "node:path";

/**
 * Where flyck keeps a build's generated files. Each platform has its own folder, so iOS and
 * Android bundling at once never rewrite each other's mirror or slot trees; tooling runs without one.
 */
export const flyckCache = (root: string, platform: string | undefined) =>
  resolve(root, "node_modules/.cache/flyck", platform ?? "tooling");

/** `to` relative to `from`, with `/` separators. */
export const posixRelative = (from: string, to: string) => relative(from, to).split(/[\\/]/).join("/");

/** A route file path without its extension or `.ios`/`.android` suffix. */
export const withoutExtension = (path: string) => path.replace(/\.[cm]?[jt]sx?$/, "").replace(/\.(ios|android)$/, "");

export const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
