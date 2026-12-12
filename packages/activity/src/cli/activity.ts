import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { SetupOptions } from "./entries";
import { appEntitlementsOutput, widgetExtensionFolders, widgetPlistOutputs } from "./widget";
import { findEntitlements } from "flyck/cli-kit";
import { readRouterPluginEntry, type ConventionOptions } from "flyck/plugin";
import { scanWidgets } from "../plugin/widgets";
import { parsePlist, writePlist, type PlistValue } from "flyck/cli-kit";
import { iosAppFolder } from "flyck/cli-kit";
import { type Output } from "flyck/cli-kit";

type Dict = Record<string, PlistValue>;

/** The Info.plist key naming the App Group, which the native module reads widget storage from. */
export const APP_GROUP_KEY = "FlyckAppGroup";
const APP_GROUPS = "com.apple.security.application-groups";
const START = "<!-- flyck live updates: generated from app.json by `flyck setup`. -->";
const END = "<!-- flyck live updates: end -->";
const PERMISSIONS = ["android.permission.POST_NOTIFICATIONS", "android.permission.POST_PROMOTED_NOTIFICATIONS"];

const isDict = (value: PlistValue | undefined): value is Dict =>
  typeof value === "object" && value !== null && !Array.isArray(value) && !("kind" in value && "text" in value);

/** Info.plist naming `appGroup` for the native module, and asking for Live Activities when on. */
export function withActivityKeys(
  plist: Dict,
  options: Pick<SetupOptions, "widgets" | "liveActivities" | "multiWindow">,
): Dict {
  const { [APP_GROUP_KEY]: _previous, ...rest } = plist;
  const next: Dict = options.widgets === undefined ? rest : { ...plist, [APP_GROUP_KEY]: options.widgets.appGroup };
  // Only turned on: an app may ask for Live Activities without flyck's.
  if (options.liveActivities === true) next.NSSupportsLiveActivities = true;
  // Only turned on, as for Live Activities: an app may support scenes for its own reasons.
  if (options.multiWindow === true) {
    const manifest = isDict(plist.UIApplicationSceneManifest) ? (plist.UIApplicationSceneManifest as Dict) : {};
    next.UIApplicationSceneManifest = { ...manifest, UIApplicationSupportsMultipleScenes: true };
  }
  return next;
}

/** Entitlements whose App Group from `setup` is `appGroup`, replacing the one an earlier run wrote. */
export function withAppGroup(entitlements: Dict, appGroup: string | undefined, owned: string | undefined): Dict {
  const current = Array.isArray(entitlements[APP_GROUPS]) ? entitlements[APP_GROUPS] : [];
  const others = current.filter((group) => group !== owned && group !== appGroup);
  const groups = appGroup === undefined ? others : [...others, appGroup];
  const { [APP_GROUPS]: _previous, ...rest } = entitlements;
  return groups.length === 0 ? rest : { ...entitlements, [APP_GROUPS]: groups };
}

/** AndroidManifest.xml with the notification permissions Live Updates need, between markers. */
export function withLiveUpdatePermissions(manifest: string, on: boolean): string {
  const start = manifest.indexOf(START);
  const end = manifest.indexOf(END);
  let source = manifest;
  let at = -1;
  if (start !== -1 && end !== -1) {
    at = manifest.lastIndexOf("\n", start) + 1;
    source = manifest.slice(0, at) + manifest.slice(manifest.indexOf("\n", end) + 1);
  }
  if (!on) return source;
  const application = /^([ \t]*)<application\b/m.exec(source);
  if (application === null) throw new Error("AndroidManifest.xml has no <application> element.");
  const indent = application[1]!;
  const lines = [START, ...PERMISSIONS.map((name) => `<uses-permission android:name="${name}" />`), END];
  const block = lines.map((line) => `${indent}${line}\n`).join("");
  // Kept where it was, so it does not trade places with another block before <application>.
  const before = at !== -1 && at <= application.index ? at : application.index;
  return source.slice(0, before) + block + source.slice(before);
}

/** Every native edit for the `widgets` and `liveActivities` options. */
export function planActivity(root: string, options: SetupOptions): { outputs: Output[]; notes: string[] } {
  const outputs: Output[] = [];
  const notes: string[] = [];
  const ios = iosAppFolder(root);
  const plistPath = join(ios, "Info.plist");
  const plist = parsePlist(readFileSync(plistPath, "utf8"));
  if (!isDict(plist)) throw new Error("Info.plist is not a dictionary.");
  const info = plist as Dict;
  const owned = typeof info[APP_GROUP_KEY] === "string" ? (info[APP_GROUP_KEY] as string) : undefined;
  outputs.push({ path: plistPath, text: writePlist(withActivityKeys(info, options)) });

  const appGroup = options.widgets?.appGroup;
  const existing = findEntitlements(ios);
  if (existing !== undefined || appGroup !== undefined) {
    const path = existing ?? join(ios, `${basename(ios)}.entitlements`);
    const current = existing === undefined ? {} : parsePlist(readFileSync(existing, "utf8"));
    if (!isDict(current)) throw new Error(`${basename(path)} is not a dictionary.`);
    outputs.push({ path, text: writePlist(withAppGroup(current, appGroup, owned)) });
    if (appGroup !== undefined) {
      const signing = appEntitlementsOutput(root, `${basename(ios)}/${basename(path)}`);
      if (signing !== undefined) outputs.push(signing.output);
      notes.push(...(signing?.notes ?? []));
    }
  }
  if (appGroup !== undefined) {
    // Widget extensions `flyck add widget` made share the app's group, so they follow a change to it.
    const extensions = widgetExtensionFolders(root);
    for (const folder of extensions) outputs.push(...widgetPlistOutputs(folder, basename(folder), appGroup));
    const conventions = (readRouterPluginEntry(root) ?? {}) as ConventionOptions;
    if (extensions.length === 0 && scanWidgets(root, conventions).length === 0)
      notes.push(
        `ios: widgets read the ${appGroup} App Group; add a *.widget.tsx file under the routes folder, or run \`flyck add widget <name>\` for a native one.`,
      );
  }

  const manifestPath = join(root, "android/app/src/main/AndroidManifest.xml");
  const manifest = readFileSync(manifestPath, "utf8");
  outputs.push({ path: manifestPath, text: withLiveUpdatePermissions(manifest, options.liveActivities === true) });
  return { outputs, notes };
}
