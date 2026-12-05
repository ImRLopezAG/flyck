import type { Plugin } from "rolldown";

/** The options of the `nitro-router/plugin/permissions` entry in app.json. Each string is a usage string. */
export interface PermissionsPluginOptions {
  /** Why the app uses the camera. */
  camera?: string;
  /** Why the app records audio. */
  microphone?: string;
  /** Why the app reads the photo library. */
  photos?: string;
  /** Why the app reads contacts. */
  contacts?: string;
  /** `whenInUse` is the foreground prompt; `always` also declares background location. */
  location?: { whenInUse: string; always?: string };
  /** The app asks for notification permission. The notifications plugin declares it when both are used. */
  notifications?: boolean;
}

const NAME = "nitro-router/plugin/permissions";
const USAGE = ["camera", "microphone", "photos", "contacts"] as const;

function record(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${NAME} option ${path} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function usage(value: unknown, path: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${NAME} option ${path} must be a non-empty usage string.`);
  }
  return value;
}

/** Validates the permissions plugin's JSON options from app.json. */
export function parsePermissions(input: unknown): PermissionsPluginOptions {
  if (input === undefined || input === null) return {};
  const value = record(input, "options");
  const allowed = [...USAGE, "location", "notifications"];
  const unknown = Object.keys(value).find((key) => !allowed.includes(key));
  if (unknown !== undefined) throw new Error(`Unknown ${NAME} option "${unknown}".`);
  const options: PermissionsPluginOptions = {};
  for (const key of USAGE) if (value[key] !== undefined) options[key] = usage(value[key], key);
  if (value.location !== undefined) {
    const location = record(value.location, "location");
    const extra = Object.keys(location).find((key) => key !== "whenInUse" && key !== "always");
    if (extra !== undefined) throw new Error(`Unknown ${NAME} option "location.${extra}".`);
    options.location = {
      whenInUse: usage(location.whenInUse, "location.whenInUse"),
      ...(location.always === undefined ? {} : { always: usage(location.always, "location.always") }),
    };
  }
  if (value.notifications !== undefined) {
    if (typeof value.notifications !== "boolean")
      throw new Error(`${NAME} option notifications must be true or false.`);
    options.notifications = value.notifications;
  }
  return options;
}

/**
 * The bundler half of `nitro-router/plugin/permissions`: it checks the options at build time and
 * makes the router bundle the permissions runtime.
 * `nitro-router setup` reads the same entry and writes the usage strings and manifest entries.
 */
export default function permissionsPlugin(_context: unknown, options: unknown): Plugin {
  parsePermissions(options);
  return {
    name: "nitro-router:permissions",
    // The router's entry imports the runtime, so routes with `permissions` work without the app
    // importing `nitro-router/permissions` itself. The runtime reaches router-core, so it goes
    // after the entry's polyfills, which define what router-core reads as it loads.
    transform(code, id) {
      if (!/[/\\]entry[/\\]index\.(?:[cm]?js|tsx?)$/.test(id) || !code.includes("virtual:nitro-router/router-entry"))
        return null;
      const runtime = 'import "nitro-router/permissions";\n';
      const polyfills = /^import ["'][^"']*\/polyfills(?:-[\w-]+)?(?:\.[cm]?js)?["'];?[ \t]*\r?\n/m.exec(code);
      if (polyfills === null) return { code: runtime + code, map: null };
      const at = polyfills.index + polyfills[0].length;
      return { code: code.slice(0, at) + runtime + code.slice(at), map: null };
    },
  };
}
