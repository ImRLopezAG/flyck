/** The options of the `@flyck/permissions/plugin` entry in app.json. Each string is a usage string. */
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
  /**
   * Why the app uses Bluetooth LE. Declares the iOS usage string and, on Android, the nearby-devices
   * permissions (scan marked `neverForLocation`) with the location permission scans need before
   * Android 12. Leave it out and nothing about Bluetooth is declared.
   */
  bluetooth?: string;
  /**
   * Why the app reads or writes NFC tags. Declares the iOS usage string and tag-reading entitlement,
   * and Android's NFC permission with the NFC feature marked optional. Leave it out and nothing about
   * NFC is declared.
   */
  nfc?: string;
}

const NAME = "@flyck/permissions/plugin";
const USAGE = ["camera", "microphone", "photos", "contacts", "bluetooth", "nfc"] as const;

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

export { default } from "./index";
