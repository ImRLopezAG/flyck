import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { LinkingPluginOptions } from "../plugin/linking";
import { parsePlist, writePlist, type PlistValue } from "./plist";
import { iosAppFolder } from "./splash";

/** One native file `setup` writes, with its new text. */
export interface TextOutput {
  path: string;
  text: string;
}

type Dict = Record<string, PlistValue>;

/** The URL type `setup` owns in Info.plist, found by this name; other URL types are left alone. */
export const URL_TYPE_NAME = "nitro-router";
const ASSOCIATED_DOMAINS = "com.apple.developer.associated-domains";
const START = "<!-- nitro-router linking: generated from app.json by `nitro-router setup`. -->";
const END = "<!-- nitro-router linking: end -->";

const IOS_BASE = { from: "NitroUISceneDelegate", to: "NitroRouterSceneDelegate", module: "NitroRouter" };
const ANDROID_BASE = {
  from: "NitroActivity",
  to: "NitroRouterActivity",
  fromImport: "com.margelo.nitroui.runtime.NitroActivity",
  toImport: "com.margelo.nitro.nitrorouter.NitroRouterActivity",
};

const isDict = (value: PlistValue | undefined): value is Dict =>
  typeof value === "object" && value !== null && !Array.isArray(value) && !("kind" in value && "text" in value);

const xml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The app's MainActivity, under android/app/src/main/java. */
function findMainActivity(root: string): string | undefined {
  const visit = (directory: string): string | undefined => {
    if (!existsSync(directory)) return undefined;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        const found = visit(path);
        if (found !== undefined) return found;
      } else if (entry.name === "MainActivity.kt") {
        return path;
      }
    }
    return undefined;
  };
  return visit(join(root, "android/app/src/main/java"));
}

/** The entitlements file of the iOS app folder, if it has one. */
function findEntitlements(folder: string): string | undefined {
  const name = readdirSync(folder).find((entry) => entry.endsWith(".entitlements"));
  return name === undefined ? undefined : join(folder, name);
}

/** Info.plist with `setup`'s URL type holding exactly `schemes`, or without it when there are none. */
export function withUrlSchemes(plist: Dict, schemes: readonly string[]): Dict {
  const types = Array.isArray(plist.CFBundleURLTypes) ? [...plist.CFBundleURLTypes] : [];
  const index = types.findIndex((type) => isDict(type) && (type as Dict).CFBundleURLName === URL_TYPE_NAME);
  const own: Dict = { CFBundleURLName: URL_TYPE_NAME, CFBundleURLSchemes: [...schemes] };
  if (schemes.length === 0) {
    if (index !== -1) types.splice(index, 1);
  } else if (index === -1) {
    types.push(own);
  } else {
    types[index] = { ...(types[index] as Dict), CFBundleURLSchemes: [...schemes] };
  }
  const next = { ...plist };
  if (types.length === 0) delete next.CFBundleURLTypes;
  else next.CFBundleURLTypes = types;
  return next;
}

/** Entitlements whose `applinks:` associated domains are exactly `domains`; other kinds stay. */
export function withAppLinks(entitlements: Dict, domains: readonly string[]): Dict {
  const current = Array.isArray(entitlements[ASSOCIATED_DOMAINS]) ? entitlements[ASSOCIATED_DOMAINS] : [];
  const others = current.filter((entry) => typeof entry !== "string" || !entry.startsWith("applinks:"));
  const next = { ...entitlements, [ASSOCIATED_DOMAINS]: [...others, ...domains.map((domain) => `applinks:${domain}`)] };
  if ((next[ASSOCIATED_DOMAINS] as PlistValue[]).length > 0) return next;
  const { [ASSOCIATED_DOMAINS]: _empty, ...rest } = next;
  return rest;
}

/** The intent filters `setup` owns inside MainActivity, between its marker comments. */
function intentFilters(linking: LinkingPluginOptions, indent: string) {
  const schemes = linking.schemes ?? [];
  const domains = linking.domains ?? [];
  if (schemes.length === 0 && domains.length === 0) return "";
  const view = [
    `${indent}  <action android:name="android.intent.action.VIEW" />`,
    `${indent}  <category android:name="android.intent.category.DEFAULT" />`,
    `${indent}  <category android:name="android.intent.category.BROWSABLE" />`,
  ];
  const lines = [`${indent}${START}`];
  if (schemes.length > 0) {
    lines.push(`${indent}<intent-filter>`, ...view);
    for (const scheme of schemes) lines.push(`${indent}  <data android:scheme="${xml(scheme)}" />`);
    lines.push(`${indent}</intent-filter>`);
  }
  if (domains.length > 0) {
    lines.push(`${indent}<intent-filter android:autoVerify="true">`, ...view);
    lines.push(`${indent}  <data android:scheme="https" />`);
    for (const domain of domains) lines.push(`${indent}  <data android:host="${xml(domain)}" />`);
    lines.push(`${indent}</intent-filter>`);
  }
  lines.push(`${indent}${END}`);
  return `${lines.join("\n")}\n`;
}

/** AndroidManifest.xml with `setup`'s intent filters in MainActivity matching `linking`. */
export function withIntentFilters(manifest: string, linking: LinkingPluginOptions): string {
  const open = /<activity\b[^>]*android:name="\.MainActivity"[^>]*?(\/?)>/.exec(manifest);
  if (open === null) throw new Error("AndroidManifest.xml has no .MainActivity activity.");
  const lineStart = manifest.lastIndexOf("\n", open.index) + 1;
  const activityIndent = manifest.slice(lineStart, open.index);
  const inner = `${activityIndent}  `;
  let body: string;
  let afterOpen = open.index + open[0].length;
  let close: number;
  let source = manifest;
  if (open[1] === "/") {
    // A self-closing activity gets a body to hold the filters.
    const expanded = `${open[0].slice(0, -2).trimEnd()}>\n${activityIndent}</activity>`;
    source = manifest.slice(0, open.index) + expanded + manifest.slice(afterOpen);
    afterOpen = open.index + expanded.indexOf(">") + 1;
  }
  close = source.indexOf("</activity>", afterOpen);
  body = source.slice(afterOpen, close);
  const start = body.indexOf(START);
  const end = body.indexOf(END);
  if (start !== -1 && end !== -1) {
    const from = body.lastIndexOf("\n", start) + 1;
    const to = body.indexOf("\n", end) + 1;
    body = body.slice(0, from) + body.slice(to);
  }
  const filters = intentFilters(linking, inner);
  const closeLineStart = body.lastIndexOf("\n") + 1;
  body = body.slice(0, closeLineStart) + filters + body.slice(closeLineStart);
  return source.slice(0, afterOpen) + body + source.slice(close);
}

/** The SceneDelegate subclassing `NitroRouterSceneDelegate`, importing its module. */
export function withSceneDelegateBase(source: string): string | undefined {
  if (new RegExp(`:\\s*${IOS_BASE.to}\\b`).test(source)) return source;
  const base = new RegExp(`(class\\s+SceneDelegate\\s*:\\s*)${IOS_BASE.from}\\b`);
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

/** The MainActivity extending `NitroRouterActivity`. */
export function withActivityBase(source: string): string | undefined {
  if (new RegExp(`:\\s*${ANDROID_BASE.to}\\s*\\(`).test(source)) return source;
  const base = new RegExp(`(class\\s+MainActivity\\s*:\\s*)${ANDROID_BASE.from}(\\s*\\()`);
  if (!base.test(source)) return undefined;
  let next = source.replace(base, `$1${ANDROID_BASE.to}$2`);
  const importLine = new RegExp(`^import[ \\t]+${ANDROID_BASE.fromImport.replace(/\./g, "\\.")}[ \\t]*$`, "m");
  next = importLine.test(next)
    ? next.replace(importLine, `import ${ANDROID_BASE.toImport}`)
    : next.replace(/^(package\s+\S+\s*\n)/m, `$1\nimport ${ANDROID_BASE.toImport}\n`);
  return next;
}

export interface LinkingPlan {
  outputs: TextOutput[];
  /** What `setup` could not change itself, for the developer to do. */
  notes: string[];
}

/** Every native linking edit `setup` makes, from the plugin's `linking` option. */
export function planLinking(root: string, linking: LinkingPluginOptions): LinkingPlan {
  const outputs: TextOutput[] = [];
  const notes: string[] = [];
  const ios = iosAppFolder(root);

  const sceneDelegate = join(ios, "SceneDelegate.swift");
  if (existsSync(sceneDelegate)) {
    const next = withSceneDelegateBase(readFileSync(sceneDelegate, "utf8"));
    if (next === undefined) notes.push(`${basename(sceneDelegate)}: make SceneDelegate subclass ${IOS_BASE.to}.`);
    else outputs.push({ path: sceneDelegate, text: next });
  } else {
    notes.push(`ios: no SceneDelegate.swift; make the app's scene delegate subclass ${IOS_BASE.to}.`);
  }

  const plistPath = join(ios, "Info.plist");
  const plist = parsePlist(readFileSync(plistPath, "utf8"));
  if (!isDict(plist)) throw new Error("Info.plist is not a dictionary.");
  outputs.push({ path: plistPath, text: writePlist(withUrlSchemes(plist, linking.schemes ?? [])) });

  const domains = linking.domains ?? [];
  const existing = findEntitlements(ios);
  if (existing !== undefined || domains.length > 0) {
    const path = existing ?? join(ios, `${basename(ios)}.entitlements`);
    const current = existing === undefined ? {} : parsePlist(readFileSync(existing, "utf8"));
    if (!isDict(current)) throw new Error(`${basename(path)} is not a dictionary.`);
    outputs.push({ path, text: writePlist(withAppLinks(current, domains)) });
    if (existing === undefined) {
      notes.push(`ios: set the app target's Code Signing Entitlements to ${basename(ios)}/${basename(path)}.`);
    }
  }

  const activity = findMainActivity(root);
  if (activity !== undefined) {
    const next = withActivityBase(readFileSync(activity, "utf8"));
    if (next === undefined) notes.push(`MainActivity.kt: make MainActivity extend ${ANDROID_BASE.to}.`);
    else outputs.push({ path: activity, text: next });
  } else {
    notes.push(`android: no MainActivity.kt; make the app's activity extend ${ANDROID_BASE.to}.`);
  }

  const manifestPath = join(root, "android/app/src/main/AndroidManifest.xml");
  outputs.push({ path: manifestPath, text: withIntentFilters(readFileSync(manifestPath, "utf8"), linking) });
  return { outputs, notes };
}

/** What differs between the plugin's `linking` option and the native files, one line each. */
export function doctorLinking(root: string, linking: LinkingPluginOptions): string[] {
  const problems: string[] = [];
  const ios = iosAppFolder(root);
  const schemes = linking.schemes ?? [];
  const domains = linking.domains ?? [];

  const sceneDelegate = join(ios, "SceneDelegate.swift");
  if (!existsSync(sceneDelegate) || !new RegExp(`:\\s*${IOS_BASE.to}\\b`).test(readFileSync(sceneDelegate, "utf8"))) {
    problems.push(`ios: SceneDelegate does not subclass ${IOS_BASE.to}.`);
  }
  const plist = parsePlist(readFileSync(join(ios, "Info.plist"), "utf8")) as Dict;
  const types = Array.isArray(plist.CFBundleURLTypes) ? plist.CFBundleURLTypes : [];
  const own = types.find((type) => isDict(type) && (type as Dict).CFBundleURLName === URL_TYPE_NAME) as
    | Dict
    | undefined;
  const listed = (Array.isArray(own?.CFBundleURLSchemes) ? own.CFBundleURLSchemes : []).filter(
    (entry): entry is string => typeof entry === "string",
  );
  for (const scheme of schemes) {
    if (!listed.includes(scheme)) problems.push(`ios: URL scheme "${scheme}" is missing from Info.plist.`);
  }
  for (const scheme of listed) {
    if (!schemes.includes(scheme))
      problems.push(`ios: Info.plist lists URL scheme "${scheme}", which app.json does not.`);
  }
  const entitlementsPath = findEntitlements(ios);
  const entitlements =
    entitlementsPath === undefined ? {} : (parsePlist(readFileSync(entitlementsPath, "utf8")) as Dict);
  const appLinks = (Array.isArray(entitlements[ASSOCIATED_DOMAINS]) ? entitlements[ASSOCIATED_DOMAINS] : [])
    .filter((entry): entry is string => typeof entry === "string" && entry.startsWith("applinks:"))
    .map((entry) => entry.slice("applinks:".length));
  for (const domain of domains) {
    if (!appLinks.includes(domain))
      problems.push(`ios: associated domain "applinks:${domain}" is missing from the entitlements.`);
  }
  for (const domain of appLinks) {
    if (!domains.includes(domain))
      problems.push(`ios: the entitlements list "applinks:${domain}", which app.json does not.`);
  }

  const activity = findMainActivity(root);
  if (activity === undefined || !new RegExp(`:\\s*${ANDROID_BASE.to}\\s*\\(`).test(readFileSync(activity, "utf8"))) {
    problems.push(`android: MainActivity does not extend ${ANDROID_BASE.to}.`);
  }
  const manifest = readFileSync(join(root, "android/app/src/main/AndroidManifest.xml"), "utf8");
  if (withIntentFilters(manifest, linking) !== manifest) {
    problems.push("android: MainActivity's intent filters do not match app.json's linking.");
  }
  return problems;
}
