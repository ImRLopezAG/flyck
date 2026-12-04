/** A static home-screen shortcut from app.json, which `nitro-router setup` writes natively. */
export interface StaticShortcut {
  /** A stable id, such as `new-note`. */
  id: string;
  title: string;
  /** An SF Symbol name on iOS, a drawable resource name on Android. */
  icon?: string | { ios?: string; android?: string };
  /** The app href the shortcut opens, such as `/notes/new`. */
  to: string;
}

const ID = /^[A-Za-z0-9._-]{1,64}$/;
const ICON = /^[A-Za-z0-9._-]{1,128}$/;
/** An app path: one leading slash, no scheme or protocol-relative start. */
const APP_PATH = /^\/(?![/\\])[^\s<>"]*$/;

/**
 * Validates the `shortcuts` option, naming the first wrong entry. The values end up in
 * Info.plist and an Android resource file, so only plain values are accepted.
 */
export function parseShortcuts(input: unknown): StaticShortcut[] {
  if (!Array.isArray(input)) throw new Error(`nitro-router/plugin option "shortcuts" must be an array.`);
  const ids = new Set<string>();
  return input.map((entry: unknown, index) => {
    const at = `shortcuts[${index}]`;
    if (typeof entry !== "object" || entry === null || Array.isArray(entry))
      throw new Error(`${at} must be an object.`);
    const { id, title, icon, to, ...rest } = entry as Record<string, unknown>;
    const unknown = Object.keys(rest)[0];
    if (unknown !== undefined) throw new Error(`Unknown nitro-router/plugin option "${at}.${unknown}".`);
    if (typeof id !== "string" || !ID.test(id)) throw new Error(`${at}.id must be letters, digits, ".", "_" or "-".`);
    if (ids.has(id)) throw new Error(`${at}.id "${id}" is used twice.`);
    const resource = id.replace(/[^A-Za-z0-9_]/g, "_");
    const clash = [...ids].find((other) => other.replace(/[^A-Za-z0-9_]/g, "_") === resource);
    if (clash !== undefined) throw new Error(`${at}.id "${id}" names the same Android resource as "${clash}".`);
    ids.add(id);
    if (typeof title !== "string" || title.trim() === "" || title.length > 100) {
      throw new Error(`${at}.title must be a non-empty string of at most 100 characters.`);
    }
    if (typeof to !== "string" || !APP_PATH.test(to))
      throw new Error(`${at}.to must be an app path such as "/notes/new".`);
    const shortcut: StaticShortcut = { id, title, to };
    if (icon !== undefined) shortcut.icon = parseIcon(icon, at);
    return shortcut;
  });
}

function parseIcon(icon: unknown, at: string): StaticShortcut["icon"] {
  if (typeof icon === "string" && ICON.test(icon)) return icon;
  if (typeof icon === "object" && icon !== null && !Array.isArray(icon)) {
    const { ios, android, ...rest } = icon as Record<string, unknown>;
    const valid = (value: unknown) => value === undefined || (typeof value === "string" && ICON.test(value));
    if (Object.keys(rest).length === 0 && valid(ios) && valid(android)) {
      return {
        ...(ios === undefined ? {} : { ios: ios as string }),
        ...(android === undefined ? {} : { android: android as string }),
      };
    }
  }
  throw new Error(`${at}.icon must be a symbol name, or { ios, android } symbol names.`);
}

/** The icon name a platform uses, if any. */
export function iconFor(shortcut: StaticShortcut, platform: "ios" | "android"): string | undefined {
  return typeof shortcut.icon === "string" ? shortcut.icon : shortcut.icon?.[platform];
}
