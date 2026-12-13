// permissions — begin
import { existsSync, readFileSync } from "node:fs";
import { withoutManifestBlock } from "flyck/cli-kit";
import { join } from "node:path";
import { parsePermissions, type PermissionsPluginOptions } from "../plugin/permissions";
import { readAppEntry } from "flyck/cli-kit";
const readNotificationsEntry = (root: string) => readAppEntry(root, "@flyck/notifications/plugin");
import { parsePlist, type PlistValue } from "flyck/cli-kit";
import { iosAppFolder, writePlist, findEntitlements } from "flyck/cli-kit";
import { basename } from "node:path";
import { type Output } from "flyck/cli-kit";
import { planUsageStrings } from "flyck/cli-kit";

type Dict = Record<string, PlistValue>;

const ENTRY = "@flyck/permissions/plugin";
/** The Info.plist key `setup` owns: the usage-string keys it wrote, so it can remove them later. */
export const PERMISSIONS_KEY = "FlyckPermissions";
/** The entitlement Core NFC needs. `TAG` covers NDEF reader sessions; App Store builds refuse `NDEF`. */
export const NFC_ENTITLEMENT = "com.apple.developer.nfc.readersession.formats";
const NFC_TAG_OWNED = "FlyckOwnsNfcTag";
const NFC_USAGE = "NFCReaderUsageDescription";
const MANIFEST = "android/app/src/main/AndroidManifest.xml";
const MARKERS = {
  start: "<!-- flyck permissions: generated from app.json by `flyck setup`. -->",
  end: "<!-- flyck permissions: end -->",
};

const isDict = (value: PlistValue | undefined): value is Dict =>
  typeof value === "object" && value !== null && !Array.isArray(value) && !("kind" in value && "text" in value);

/** The options of the @flyck/permissions/plugin entry in app.json, or undefined without one. */
export function readPermissionsEntry(root: string): PermissionsPluginOptions | undefined {
  const app = JSON.parse(readFileSync(join(root, "app.json"), "utf8")) as { bundler?: { plugins?: unknown[] } };
  for (const entry of app.bundler?.plugins ?? []) {
    if (entry === ENTRY) return {};
    if (Array.isArray(entry) && entry[0] === ENTRY) return parsePermissions(entry[1]);
  }
  return undefined;
}

/** The iOS usage strings the options declare, keyed by Info.plist key, in the source language. */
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
    ...(options.bluetooth === undefined ? {} : { NSBluetoothAlwaysUsageDescription: options.bluetooth }),
    ...(options.nfc === undefined ? {} : { [NFC_USAGE]: options.nfc }),
  };
}

/** The usage-string keys an earlier run wrote that the options no longer declare. */
function staleKeys(plist: Dict, strings: Record<string, string>): string[] {
  const previous = Array.isArray(plist[PERMISSIONS_KEY]) ? (plist[PERMISSIONS_KEY] as PlistValue[]) : [];
  return previous.filter((key): key is string => typeof key === "string" && !(key in strings));
}

/** Records the written keys in `FlyckPermissions`, or removes it when there are none. */
const withPermissionsKey =
  (keys: string[]) =>
  (plist: Dict): Dict => {
    const { [PERMISSIONS_KEY]: _previous, ...rest } = plist;
    // The key stays where it is on a rerun, so the file is not reordered.
    return keys.length === 0 ? rest : { ...plist, [PERMISSIONS_KEY]: keys };
  };

/**
 * The `uses-permission` lines the options need. Photos ask for the images permission on Android 13
 * and later, the partial-access one on 14 and later, and the storage one before 13.
 * `notifications` is left to the notifications plugin when the app uses it, since that one owns
 * POST_NOTIFICATIONS.
 */
export function androidPermissionNames(
  options: PermissionsPluginOptions,
  notificationsPluginUsed: boolean,
): { name: string; attributes?: string; element?: "uses-feature" }[] {
  const named = (name: string, attributes?: string) => ({
    name: `android.permission.${name}`,
    ...(attributes === undefined ? {} : { attributes }),
  });
  const legacy = 'android:maxSdkVersion="30"';
  const optionalFeature = (name: string) => ({
    name: `android.hardware.${name}`,
    attributes: 'android:required="false"',
    element: "uses-feature" as const,
  });
  const all = [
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
    ...(options.bluetooth === undefined
      ? []
      : [
          named("BLUETOOTH_SCAN", 'android:usesPermissionFlags="neverForLocation"'),
          named("BLUETOOTH_CONNECT"),
          named("BLUETOOTH", legacy),
          named("BLUETOOTH_ADMIN", legacy),
          // Scans return nothing without it before Android 12. Skipped below when `location` asks for it.
          named("ACCESS_FINE_LOCATION", legacy),
          optionalFeature("bluetooth_le"),
        ]),
    ...(options.nfc === undefined ? [] : [named("NFC"), optionalFeature("nfc")]),
  ];
  // The first declaration of a name wins, so location's unrestricted one replaces Bluetooth's legacy one.
  return all.filter((entry, index) => all.findIndex((other) => other.name === entry.name) === index);
}

/** `source` without the lines between the markers, and where they were (or -1). */
function withoutBlock(source: string): [string, number] {
  return withoutManifestBlock(source, MARKERS);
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
    .map(
      ({ name, attributes, element = "uses-permission" }) =>
        `<${element} android:name="${name}"${attributes ? ` ${attributes}` : ""} />`,
    );
  if (lines.length === 0) return source;
  const indent = application[1]!;
  const block = [MARKERS.start, ...lines, MARKERS.end].map((line) => `${indent}${line}\n`).join("");
  const insertAt = at !== -1 && at <= application.index ? at : application.index;
  return source.slice(0, insertAt) + block + source.slice(insertAt);
}

/**
 * Every native edit for the permissions plugin entry: the usage strings, localized with i18n
 * configured, and the manifest's permissions. Without the entry, removes what `setup` wrote.
 * Keys an earlier run wrote that the options no longer declare are removed, found through the
 * `FlyckPermissions` key; other keys stay.
 */
export function planPermissions(
  root: string,
  options: PermissionsPluginOptions | undefined,
): { outputs: Output[]; notes: string[] } {
  const plist = parsePlist(readFileSync(join(iosAppFolder(root), "Info.plist"), "utf8"));
  if (!isDict(plist)) throw new Error("Info.plist is not a dictionary.");
  const strings = options === undefined ? {} : usageStrings(options);
  const ios = iosAppFolder(root);
  const ownedTag = (plist as Dict)[NFC_TAG_OWNED] === true;
  const enableNfc = options?.nfc !== undefined;
  const entitlements = enableNfc || ownedTag ? findEntitlements(ios) : undefined;
  const current = entitlements === undefined ? {} : parsePlist(readFileSync(entitlements, "utf8"));
  if (!isDict(current)) throw new Error("The app entitlements must be a dictionary.");
  const formats = (current as Dict)[NFC_ENTITLEMENT];
  const addTag = enableNfc && (ownedTag || !Array.isArray(formats) || !formats.includes("TAG"));
  const { outputs, notes } = planUsageStrings(root, {
    strings,
    stale: staleKeys(plist, strings),
    plist: (value) => {
      const next = withPermissionsKey(Object.keys(strings))(value);
      if (addTag) next[NFC_TAG_OWNED] = true;
      else delete next[NFC_TAG_OWNED];
      return next;
    },
    label: "The permission usage strings",
  });
  if (enableNfc || (ownedTag && entitlements !== undefined)) {
    const path = entitlements ?? join(ios, `${basename(ios)}.entitlements`);
    outputs.push({ path, text: writePlist(withNfcEntitlement(current, enableNfc)) });
    if (entitlements === undefined)
      notes.push(`ios: set the app target's Code Signing Entitlements to ${basename(ios)}/${basename(path)}.`);
  }
  const manifestPath = join(root, MANIFEST);
  const used = readNotificationsEntry(root) !== undefined;
  outputs.push({ path: manifestPath, text: withPermissionManifest(readFileSync(manifestPath, "utf8"), options, used) });
  return { outputs, notes };
}

/**
 * Entitlements with Core NFC's tag-reading formats when `nfc` is on, or without the key when it is
 * off. Formats another tool added (such as `PACE`) are kept.
 */
export function withNfcEntitlement(entitlements: Dict, nfc: boolean): Dict {
  const { [NFC_ENTITLEMENT]: previous, ...rest } = entitlements;
  if (!nfc) {
    if (!Array.isArray(previous)) return entitlements;
    const kept = previous.filter((format) => format !== "TAG");
    return kept.length ? { ...entitlements, [NFC_ENTITLEMENT]: kept } : rest;
  }
  const formats = Array.isArray(previous) ? previous.filter((format) => format !== "NDEF") : [];
  return { ...entitlements, [NFC_ENTITLEMENT]: formats.includes("TAG") ? formats : [...formats, "TAG"] };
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
  if (options.nfc !== undefined) {
    const path = findEntitlements(iosAppFolder(root));
    const current = path === undefined ? {} : (parsePlist(readFileSync(path, "utf8")) as Dict);
    const formats = (current as Dict)[NFC_ENTITLEMENT];
    if (!Array.isArray(formats) || !formats.includes("TAG"))
      problems.push(`ios: the entitlements lack ${NFC_ENTITLEMENT} with "TAG"; run flyck setup.`);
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
