import { existsSync, readFileSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseNotifications, type NotificationsPluginOptions } from "../plugin/notifications";
import { findEntitlements } from "./linking";
import { parsePlist, writePlist, type PlistValue } from "./plist";
import { applySplash, iosAppFolder, type Output } from "./splash";

type Dict = Record<string, PlistValue>;

const ENTRY = "nitro-router/plugin/notifications";
/** The Info.plist key `setup` owns: the native module reads `provisional` from it. */
export const NOTIFICATIONS_KEY = "NitroRouterNotifications";
const APS = "aps-environment";
const BACKGROUND_MODES = "UIBackgroundModes";
const REMOTE = "remote-notification";
const PERMISSION = "android.permission.POST_NOTIFICATIONS";
const RECEIVER = "com.margelo.nitro.nitrorouter.NotificationAlarmReceiver";
/** Restores scheduled notifications after a reboot or an app update, which clear every alarm. */
const BOOT_RECEIVER = "com.margelo.nitro.nitrorouter.NotificationBootReceiver";
// notifications-routing — begin
const TEST_PUSH_RECEIVER = "com.margelo.nitro.nitrorouter.NotificationTestPushReceiver";
// notifications-routing — end
const BOOT_PERMISSION = "android.permission.RECEIVE_BOOT_COMPLETED";
const SERVICE_CLASS = "dev.nitrorouter.fcm.NitroRouterMessagingService";
const SERVICE_FILE = "android/app/src/main/java/dev/nitrorouter/fcm/NitroRouterMessagingService.kt";
const CHANNELS_FILE = "android/app/src/main/res/raw/nitro_router_notifications.json";
const GOOGLE_SERVICES_JSON = "android/app/google-services.json";
const GRADLE_MARK = "// nitro-router notifications";
const GOOGLE_SERVICES_VERSION = "4.4.2";
const FIREBASE_MESSAGING_VERSION = "24.1.0";

const PERMISSION_MARKERS = {
  start: "<!-- nitro-router notifications: generated from app.json by `nitro-router setup`. -->",
  end: "<!-- nitro-router notifications: end -->",
};
const APPLICATION_MARKERS = {
  start: "<!-- nitro-router notification components: generated from app.json by `nitro-router setup`. -->",
  end: "<!-- nitro-router notification components: end -->",
};

const IOS_BASE = { from: "NitroUIAppDelegate", to: "NitroRouterAppDelegate", module: "NitroRouter" };

const isDict = (value: PlistValue | undefined): value is Dict =>
  typeof value === "object" && value !== null && !Array.isArray(value) && !("kind" in value && "text" in value);
const subclassesRouterAppDelegate = (source: string) => new RegExp(`:\\s*${IOS_BASE.to}\\b`).test(source);

/** The options of the nitro-router/plugin/notifications entry in app.json, or undefined without one. */
export function readNotificationsEntry(root: string): NotificationsPluginOptions | undefined {
  const app = JSON.parse(readFileSync(join(root, "app.json"), "utf8")) as { bundler?: { plugins?: unknown[] } };
  for (const entry of app.bundler?.plugins ?? []) {
    if (entry === ENTRY) return {};
    if (Array.isArray(entry) && entry[0] === ENTRY) return parseNotifications(entry[1]);
  }
  return undefined;
}

/** The app delegate subclassing `NitroRouterAppDelegate`, importing its module. */
export function withAppDelegateBase(source: string): string | undefined {
  if (subclassesRouterAppDelegate(source)) return source;
  const base = new RegExp(`(class\\s+\\w+\\s*:\\s*)${IOS_BASE.from}\\b`);
  if (!base.test(source)) return undefined;
  let next = source.replace(base, `$1${IOS_BASE.to}`);
  if (!new RegExp(`^import[ \\t]+${IOS_BASE.module}[ \\t]*$`, "m").test(next)) {
    const imports = [...next.matchAll(/^(?:public |internal )?import[ \t]+\S+[ \t]*$/gm)];
    const last = imports.at(-1);
    const at = last === undefined ? 0 : last.index + last[0].length + 1;
    next = `${next.slice(0, at)}import ${IOS_BASE.module}\n${next.slice(at)}`;
  }
  return next;
}

/**
 * Info.plist with the `remote-notification` background mode and the key recording `provisional`.
 * Without options it removes what an earlier run wrote, found by that key.
 */
export function withNotificationKeys(plist: Dict, options: NotificationsPluginOptions | undefined): Dict {
  const modes = (Array.isArray(plist[BACKGROUND_MODES]) ? plist[BACKGROUND_MODES] : []) as PlistValue[];
  if (options === undefined) {
    if (!(NOTIFICATIONS_KEY in plist)) return plist;
    const { [NOTIFICATIONS_KEY]: _owned, [BACKGROUND_MODES]: _modes, ...rest } = plist;
    const others = modes.filter((mode) => mode !== REMOTE);
    return others.length === 0 ? rest : { ...rest, [BACKGROUND_MODES]: others };
  }
  return {
    ...plist,
    [BACKGROUND_MODES]: modes.includes(REMOTE) ? modes : [...modes, REMOTE],
    [NOTIFICATIONS_KEY]: { provisional: options.ios?.provisional === true },
  };
}

/** Entitlements with `aps-environment` from the options, or without it once `setup` owned it. */
export function withPushEntitlement(entitlements: Dict, options: NotificationsPluginOptions | undefined): Dict {
  if (options !== undefined) return { ...entitlements, [APS]: options.ios?.mode ?? "development" };
  const { [APS]: _previous, ...rest } = entitlements;
  return rest;
}

/** `source` without the lines between `markers`, and where they were (or -1). */
function withoutBlock(source: string, markers: { start: string; end: string }): [string, number] {
  const start = source.indexOf(markers.start);
  const end = source.indexOf(markers.end);
  if (start === -1 || end === -1) return [source, -1];
  const at = source.lastIndexOf("\n", start) + 1;
  return [source.slice(0, at) + source.slice(source.indexOf("\n", end) + 1), at];
}

function block(lines: readonly string[], markers: { start: string; end: string }, indent: string) {
  if (lines.length === 0) return "";
  return [markers.start, ...lines, markers.end].map((line) => `${indent}${line}\n`).join("");
}

/**
 * AndroidManifest.xml with the notification permission before `<application>` (unless another
 * block, such as Live Updates', already asks for it), and the alarm receiver and FCM service
 * inside it. Without options both blocks go.
 */
export function withNotificationManifest(manifest: string, options: NotificationsPluginOptions | undefined): string {
  let [source, permissionAt] = withoutBlock(manifest, PERMISSION_MARKERS);
  let at: number;
  [source, at] = withoutBlock(source, APPLICATION_MARKERS);
  if (options === undefined) return source;

  const application = /^([ \t]*)<application\b/m.exec(source);
  const close = /^([ \t]*)<\/application>/m.exec(source);
  if (application === null || close === null) throw new Error("AndroidManifest.xml has no <application> element.");
  const indent = application[1]!;
  const components = [
    `<receiver android:name="${RECEIVER}" android:exported="false" />`,
    // Exported only so the system's protected boot broadcasts reach it.
    `<receiver android:name="${BOOT_RECEIVER}" android:exported="true">`,
    "  <intent-filter>",
    '    <action android:name="android.intent.action.BOOT_COMPLETED" />',
    '    <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />',
    "  </intent-filter>",
    "</receiver>",
    // notifications-routing — begin
    // The devtools "send test push" reaches it through adb. Only the shell holds DUMP, and the
    // receiver ignores broadcasts in builds that are not debuggable.
    `<receiver android:name="${TEST_PUSH_RECEIVER}" android:exported="true" android:permission="android.permission.DUMP" />`,
    // notifications-routing — end
  ];
  if (options.android?.provider === "fcm") {
    components.push(
      `<service android:name="${SERVICE_CLASS}" android:exported="false">`,
      "  <intent-filter>",
      '    <action android:name="com.google.firebase.MESSAGING_EVENT" />',
      "  </intent-filter>",
      "</service>",
    );
  }
  const inner = block(components, APPLICATION_MARKERS, `${close[1]!}  `);
  const insertAt = at !== -1 && at > application.index && at <= close.index ? at : close.index;
  source = source.slice(0, insertAt) + inner + source.slice(insertAt);

  const asks = (name: string) => new RegExp(`android:name="${name.replace(/\./g, "\\.")}"`).test(source);
  const permissions = [PERMISSION, BOOT_PERMISSION]
    .filter((name) => !asks(name))
    .map((name) => `<uses-permission android:name="${name}" />`);
  const permission = block(permissions, PERMISSION_MARKERS, indent);
  // Kept where it was, so it does not trade places with another block before <application>.
  const before = permissionAt !== -1 && permissionAt <= application.index ? permissionAt : application.index;
  return source.slice(0, before) + permission + source.slice(before);
}

/** The channels file the native module creates its channels from. */
export function channelsJson(options: NotificationsPluginOptions): string {
  const channels = (options.android?.channels ?? []).map(({ id, name, importance, description }) => ({
    id,
    name,
    importance: importance ?? "default",
    ...(description === undefined ? {} : { description }),
  }));
  return `${JSON.stringify({ channels }, null, 2)}\n`;
}

const marked = (line: string) => line.trimEnd().endsWith(GRADLE_MARK);

const unmarked = (source: string) =>
  source
    .split("\n")
    .filter((line) => !marked(line))
    .join("\n");

/** A Kotlin Gradle script with `lines`, marked as `setup`'s, at the end of its `name { … }` block. */
function withGradleLines(clean: string, name: string, lines: readonly string[]): string {
  if (lines.length === 0) return clean;
  const open = new RegExp(`^${name}\\s*\\{[ \\t]*$`, "m").exec(clean);
  const added = lines.map((line) => `  ${line} ${GRADLE_MARK}\n`).join("");
  if (open === null) return `${clean.trimEnd()}\n\n${name} {\n${added}}\n`;
  const close = /^\}/m.exec(clean.slice(open.index + open[0].length));
  if (close === null) throw new Error(`The Gradle script's ${name} block is not closed.`);
  const at = open.index + open[0].length + close.index;
  return clean.slice(0, at) + added + clean.slice(at);
}

/** The app's build.gradle.kts with the google-services plugin and firebase-messaging when FCM is on. */
export function withAppGradle(source: string, fcm: boolean): string {
  const plugins = withGradleLines(unmarked(source), "plugins", fcm ? ['id("com.google.gms.google-services")'] : []);
  return withGradleLines(
    plugins,
    "dependencies",
    fcm ? [`implementation("com.google.firebase:firebase-messaging:${FIREBASE_MESSAGING_VERSION}")`] : [],
  );
}

/** The root build.gradle.kts declaring the google-services plugin when FCM is on. */
export function withRootGradle(source: string, fcm: boolean): string {
  return withGradleLines(
    unmarked(source),
    "plugins",
    fcm ? [`id("com.google.gms.google-services") version "${GOOGLE_SERVICES_VERSION}" apply false`] : [],
  );
}

/** nitro-router's package folder, holding the messaging service `setup` copies into FCM apps. */
function packageRoot(): string {
  let directory = dirname(fileURLToPath(import.meta.url));
  for (;;) {
    const manifest = join(directory, "package.json");
    if (
      existsSync(manifest) &&
      (JSON.parse(readFileSync(manifest, "utf8")) as { name?: string }).name === "nitro-router"
    ) {
      return directory;
    }
    const parent = dirname(directory);
    if (parent === directory) throw new Error("Could not find the nitro-router package folder.");
    directory = parent;
  }
}

interface NotificationsPlan {
  outputs: Output[];
  /** Files an earlier run wrote that the options no longer want. */
  removals: string[];
  notes: string[];
}

/** Every native edit for the notifications plugin entry; without it, removes what `setup` wrote. */
export function planNotifications(root: string, options: NotificationsPluginOptions | undefined): NotificationsPlan {
  const outputs: Output[] = [];
  const removals: string[] = [];
  const notes: string[] = [];
  const ios = iosAppFolder(root);
  const fcm = options?.android?.provider === "fcm";

  const plistPath = join(ios, "Info.plist");
  const plist = parsePlist(readFileSync(plistPath, "utf8"));
  if (!isDict(plist)) throw new Error("Info.plist is not a dictionary.");
  const owned = NOTIFICATIONS_KEY in plist;
  outputs.push({ path: plistPath, text: writePlist(withNotificationKeys(plist, options)) });

  const existing = findEntitlements(ios);
  if (options !== undefined || (owned && existing !== undefined)) {
    const path = existing ?? join(ios, `${basename(ios)}.entitlements`);
    const current = existing === undefined ? {} : parsePlist(readFileSync(existing, "utf8"));
    if (!isDict(current)) throw new Error(`${basename(path)} is not a dictionary.`);
    outputs.push({ path, text: writePlist(withPushEntitlement(current, options)) });
    if (existing === undefined) {
      notes.push(`ios: set the app target's Code Signing Entitlements to ${basename(ios)}/${basename(path)}.`);
    }
  }

  if (options !== undefined) {
    const delegate = join(ios, "AppDelegate.swift");
    const next = existsSync(delegate) ? withAppDelegateBase(readFileSync(delegate, "utf8")) : undefined;
    if (next === undefined) notes.push(`ios: make the app delegate subclass ${IOS_BASE.to}.`);
    else outputs.push({ path: delegate, text: next });
  }

  const manifestPath = join(root, "android/app/src/main/AndroidManifest.xml");
  outputs.push({ path: manifestPath, text: withNotificationManifest(readFileSync(manifestPath, "utf8"), options) });
  if (options !== undefined) outputs.push({ path: join(root, CHANNELS_FILE), text: channelsJson(options) });

  const service = join(root, SERVICE_FILE);
  if (fcm) outputs.push({ path: service, copy: join(packageRoot(), "android/fcm/NitroRouterMessagingService.kt") });
  else if (existsSync(service)) removals.push(service);

  for (const [file, edit] of [
    ["android/app/build.gradle.kts", withAppGradle],
    ["android/build.gradle.kts", withRootGradle],
  ] as const) {
    const path = join(root, file);
    if (existsSync(path)) outputs.push({ path, text: edit(readFileSync(path, "utf8"), fcm) });
    else if (fcm) notes.push(`android: add the google-services plugin and firebase-messaging to ${file}.`);
  }
  if (fcm && !existsSync(join(root, GOOGLE_SERVICES_JSON))) {
    notes.push(`android: download google-services.json from the Firebase console into ${GOOGLE_SERVICES_JSON}.`);
  }
  return { outputs, removals, notes };
}

/** Writes the notifications plan and removes the files it no longer wants. */
export function applyNotifications(root: string): { written: string[]; notes: string[] } {
  const plan = planNotifications(root, readNotificationsEntry(root));
  const written = applySplash(plan.outputs);
  for (const path of plan.removals) {
    rmSync(path);
    written.push(path);
  }
  return { written, notes: plan.notes };
}

/** What differs between the notifications plugin entry and the native files, one line each. */
export function doctorNotifications(root: string): string[] {
  const options = readNotificationsEntry(root);
  if (options === undefined) return [];
  const problems: string[] = [];
  const ios = iosAppFolder(root);
  const delegate = join(ios, "AppDelegate.swift");
  if (!existsSync(delegate) || !subclassesRouterAppDelegate(readFileSync(delegate, "utf8"))) {
    problems.push(`ios: AppDelegate does not subclass ${IOS_BASE.to}.`);
  }
  const mode = options.ios?.mode ?? "development";
  const entitlements = findEntitlements(ios);
  const current = entitlements === undefined ? {} : (parsePlist(readFileSync(entitlements, "utf8")) as Dict);
  if (current[APS] !== mode) problems.push(`ios: the entitlements lack "${APS}" = "${mode}".`);
  const plist = parsePlist(readFileSync(join(ios, "Info.plist"), "utf8")) as Dict;
  const modes = Array.isArray(plist[BACKGROUND_MODES]) ? plist[BACKGROUND_MODES] : [];
  if (!modes.includes(REMOTE)) problems.push(`ios: Info.plist lacks the "${REMOTE}" background mode.`);

  const manifest = readFileSync(join(root, "android/app/src/main/AndroidManifest.xml"), "utf8");
  if (withNotificationManifest(manifest, options) !== manifest) {
    problems.push("android: the manifest's notification permission and receiver do not match app.json.");
  }
  const channels = join(root, CHANNELS_FILE);
  if (!existsSync(channels) || readFileSync(channels, "utf8") !== channelsJson(options)) {
    problems.push("android: the notification channels file does not match app.json.");
  }
  if (options.android?.provider === "fcm") {
    const gradle = join(root, "android/app/build.gradle.kts");
    const wired =
      existsSync(gradle) && readFileSync(gradle, "utf8") === withAppGradle(readFileSync(gradle, "utf8"), true);
    if (!existsSync(join(root, SERVICE_FILE)) || !wired) {
      problems.push("android: FCM is on but the messaging service or its Gradle wiring is missing.");
    }
    if (!existsSync(join(root, GOOGLE_SERVICES_JSON))) {
      problems.push(
        `android: FCM is on but ${GOOGLE_SERVICES_JSON} is missing; download it from the Firebase console.`,
      );
    }
  }
  return problems;
}
