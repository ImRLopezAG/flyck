// permissions — begin
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parsePermissions, type PermissionsPluginOptions } from "../plugin/permissions";
import { readNotificationsEntry } from "./notifications";
import { parsePlist, writePlist, type PlistValue } from "./plist";
import { iosAppFolder, type Output } from "./splash";

type Dict = Record<string, PlistValue>;

const ENTRY = "nitro-router/plugin/permissions";
/** The Info.plist key `setup` owns: the usage-string keys it wrote, so it can remove them later. */
export const PERMISSIONS_KEY = "NitroRouterPermissions";
const MANIFEST = "android/app/src/main/AndroidManifest.xml";
const MARKERS = {
  start: "<!-- nitro-router permissions: generated from app.json by `nitro-router setup`. -->",
  end: "<!-- nitro-router permissions: end -->",
};

const isDict = (value: PlistValue | undefined): value is Dict =>
  typeof value === "object" && value !== null && !Array.isArray(value) && !("kind" in value && "text" in value);

/** The options of the nitro-router/plugin/permissions entry in app.json, or undefined without one. */
export function readPermissionsEntry(root: string): PermissionsPluginOptions | undefined {
  const app = JSON.parse(readFileSync(join(root, "app.json"), "utf8")) as { bundler?: { plugins?: unknown[] } };
  for (const entry of app.bundler?.plugins ?? []) {
    if (entry === ENTRY) return {};
    if (Array.isArray(entry) && entry[0] === ENTRY) return parsePermissions(entry[1]);
  }
  return undefined;
}

/**
 * The iOS usage strings the options declare, keyed by Info.plist key. They are written as the
 * app's base-language values. Localized permission strings plug in here: a later step reads
 * these same keys and writes one `InfoPlist.strings` per locale from the i18n catalogs, and the
 * Android labels the same way, without changing what the rest of `setup` does.
 */
export function usageStrings(options: PermissionsPluginOptions): Record<string, string> {
  return {
    ...(options.camera === undefined ? {} : { NSCameraUsageDescription: options.camera }),
    ...(options.microphone === undefined ? {} : { NSMicrophoneUsageDescription: options.microphone }),
    ...(options.photos === undefined ? {} : { NSPhotoLibraryUsageDescription: options.photos }),
    ...(options.contacts === undefined ? {} : { NSContactsUsageDescription: options.contacts }),
    ...(options.location === undefined
      ? {}
      : {
          NSLocationWhenInUseUsageDescription: options.location.whenInUse,
          // Always-on location asks through both keys; the when-in-use one shows first.
          ...(options.location.always === undefined
            ? {}
            : { NSLocationAlwaysAndWhenInUseUsageDescription: options.location.always }),
        }),
  };
}

/**
 * Info.plist with the usage strings the options declare. Keys an earlier run wrote that the
 * options no longer declare are removed, found through the `NitroRouterPermissions` key; other
 * keys stay. Without options everything an earlier run wrote goes.
 */
export function withUsageStrings(plist: Dict, options: PermissionsPluginOptions | undefined): Dict {
  const previous = Array.isArray(plist[PERMISSIONS_KEY]) ? (plist[PERMISSIONS_KEY] as PlistValue[]) : [];
  const strings = options === undefined ? {} : usageStrings(options);
  const keys = Object.keys(strings);
  // Keys stay where they are when they are still declared, so a rerun does not reorder the file.
  const stale = (key: string) =>
    key === PERMISSIONS_KEY ? keys.length === 0 : previous.includes(key) && !(key in strings);
  const kept = Object.fromEntries(Object.entries(plist).filter(([key]) => !stale(key)));
  return { ...kept, ...strings, ...(keys.length === 0 ? {} : { [PERMISSIONS_KEY]: keys }) };
}

/**
 * The `uses-permission` lines the options need. Photos ask for the images permission on Android 13
 * and later, the partial-access one on 14 and later, and the storage one before 13.
 * `notifications` is left to the notifications plugin when the app uses it, since that one owns
 * POST_NOTIFICATIONS.
 */
export function androidPermissionNames(
  options: PermissionsPluginOptions,
  notificationsPluginUsed: boolean,
): { name: string; attributes?: string }[] {
  const named = (name: string, attributes?: string) => ({
    name: `android.permission.${name}`,
    ...(attributes === undefined ? {} : { attributes }),
  });
  return [
    ...(options.camera === undefined ? [] : [named("CAMERA")]),
    ...(options.microphone === undefined ? [] : [named("RECORD_AUDIO")]),
    ...(options.photos === undefined
      ? []
      : [
          named("READ_MEDIA_IMAGES"),
          named("READ_MEDIA_VISUAL_USER_SELECTED"),
          named("READ_EXTERNAL_STORAGE", 'android:maxSdkVersion="32"'),
        ]),
    ...(options.contacts === undefined ? [] : [named("READ_CONTACTS")]),
    ...(options.location === undefined ? [] : [named("ACCESS_FINE_LOCATION"), named("ACCESS_COARSE_LOCATION")]),
    ...(options.location?.always === undefined ? [] : [named("ACCESS_BACKGROUND_LOCATION")]),
    ...(options.notifications === true && !notificationsPluginUsed ? [named("POST_NOTIFICATIONS")] : []),
  ];
}

/** `source` without the lines between the markers, and where they were (or -1). */
function withoutBlock(source: string): [string, number] {
  const start = source.indexOf(MARKERS.start);
  const end = source.indexOf(MARKERS.end);
  if (start === -1 || end === -1) return [source, -1];
  const at = source.lastIndexOf("\n", start) + 1;
  return [source.slice(0, at) + source.slice(source.indexOf("\n", end) + 1), at];
}

/**
 * AndroidManifest.xml with the permissions between markers before `<application>`, left where an
 * earlier run put them. A permission another part of the manifest already asks for is not asked
 * twice. Without options the block goes.
 */
export function withPermissionManifest(
  manifest: string,
  options: PermissionsPluginOptions | undefined,
  notificationsPluginUsed: boolean,
): string {
  const [source, at] = withoutBlock(manifest);
  if (options === undefined) return source;
  const application = /^([ \t]*)<application\b/m.exec(source);
  if (application === null) throw new Error("AndroidManifest.xml has no <application> element.");
  const asks = (name: string) => new RegExp(`android:name="${name.replace(/\./g, "\\.")}"`).test(source);
  const lines = androidPermissionNames(options, notificationsPluginUsed)
    .filter(({ name }) => !asks(name))
    .map(({ name, attributes }) => `<uses-permission android:name="${name}"${attributes ? ` ${attributes}` : ""} />`);
  if (lines.length === 0) return source;
  const indent = application[1]!;
  const block = [MARKERS.start, ...lines, MARKERS.end].map((line) => `${indent}${line}\n`).join("");
  const insertAt = at !== -1 && at <= application.index ? at : application.index;
  return source.slice(0, insertAt) + block + source.slice(insertAt);
}

/** Every native edit for the permissions plugin entry; without it, removes what `setup` wrote. */
export function planPermissions(root: string, options: PermissionsPluginOptions | undefined): { outputs: Output[] } {
  const outputs: Output[] = [];
  const plistPath = join(iosAppFolder(root), "Info.plist");
  const plist = parsePlist(readFileSync(plistPath, "utf8"));
  if (!isDict(plist)) throw new Error("Info.plist is not a dictionary.");
  outputs.push({ path: plistPath, text: writePlist(withUsageStrings(plist, options)) });
  const manifestPath = join(root, MANIFEST);
  const used = readNotificationsEntry(root) !== undefined;
  outputs.push({ path: manifestPath, text: withPermissionManifest(readFileSync(manifestPath, "utf8"), options, used) });
  return { outputs };
}

/** What differs between the permissions plugin entry and the native files, one line each. */
export function doctorPermissions(root: string): string[] {
  const options = readPermissionsEntry(root);
  if (options === undefined) return [];
  const problems: string[] = [];
  const plist = parsePlist(readFileSync(join(iosAppFolder(root), "Info.plist"), "utf8")) as Dict;
  for (const [key, value] of Object.entries(usageStrings(options))) {
    if (plist[key] !== value) problems.push(`ios: Info.plist lacks ${key} from app.json.`);
  }
  const manifestPath = join(root, MANIFEST);
  if (existsSync(manifestPath)) {
    const manifest = readFileSync(manifestPath, "utf8");
    if (withPermissionManifest(manifest, options, readNotificationsEntry(root) !== undefined) !== manifest) {
      problems.push("android: the manifest's permissions do not match app.json.");
    }
  }
  return problems;
}
// permissions — end
