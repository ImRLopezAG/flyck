import { relative } from "node:path";

/** `to` relative to `from`, with `/` separators. */
export const posixRelative = (from: string, to: string) => relative(from, to).split(/[\\/]/).join("/");

/** A route file path without its extension or `.ios`/`.android` suffix. */
export const withoutExtension = (path: string) => path.replace(/\.[cm]?[jt]sx?$/, "").replace(/\.(ios|android)$/, "");

export const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
