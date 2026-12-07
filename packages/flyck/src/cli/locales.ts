import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readI18nEntry } from "../plugin/i18n/entry";
import { parsePlist, writePlist, type PlistValue } from "../cli-kit/plist";
import { iosAppFolder } from "../cli-kit/paths";
import { type Output } from "../cli-kit/apply";

const MANIFEST = "android/app/src/main/AndroidManifest.xml";
const LOCALES_FILE = "android/app/src/main/res/xml/locales_config.xml";
/** What the activity handles itself, so a per-app language change does not recreate it and reload the app. */
const CONFIG_CHANGES = ["locale", "layoutDirection"];

/** Android's list of the app's languages, which the system's per-app language setting offers. */
export function localesConfig(locales: readonly string[]): string {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    "<!-- Generated from app.json by `flyck setup`. -->",
    '<locale-config xmlns:android="http://schemas.android.com/apk/res/android">',
    ...locales.map((locale) => `  <locale android:name="${locale}" />`),
    "</locale-config>",
    "",
  ].join("\n");
}

/** Adds the attribute to the first opening tag `tag` matches, or rewrites its value with `update`. */
function withAttribute(xml: string, tag: RegExp, name: string, update: (current: string | undefined) => string) {
  const match = tag.exec(xml);
  if (match === null) throw new Error(`AndroidManifest.xml has no ${tag.source} element.`);
  const open = match[0];
  const attribute = new RegExp(`\\s${name}="([^"]*)"`).exec(open);
  const value = update(attribute?.[1]);
  const next =
    attribute === null
      ? open.replace(/(\s*\/?>)$/, ` ${name}="${value}"$1`)
      : open.replace(attribute[0], ` ${name}="${value}"`);
  return xml.slice(0, match.index) + next + xml.slice(match.index + open.length);
}

/** The manifest pointing `<application>` at the locale list, with the activity handling locale changes. */
export function withLocaleManifest(manifest: string): string {
  const application = withAttribute(
    manifest,
    /<application\b[^>]*>/,
    "android:localeConfig",
    () => "@xml/locales_config",
  );
  return withAttribute(application, /<activity\b[^>]*>/, "android:configChanges", (current) => {
    const changes = current === undefined || current === "" ? [] : current.split("|");
    return [...changes, ...CONFIG_CHANGES.filter((change) => !changes.includes(change))].join("|");
  });
}

/**
 * The locale lists from app.json's flyck/plugin/i18n entry: Android's `locales_config.xml`
 * and iOS's `CFBundleLocalizations`, which list the app's languages in the system's per-app
 * language settings. Nothing without the entry.
 */
export function planLocales(root: string): { outputs: Output[] } {
  const config = readI18nEntry(root);
  if (config === undefined) return { outputs: [] };
  const manifest = join(root, MANIFEST);
  const plistPath = join(iosAppFolder(root), "Info.plist");
  const plist = parsePlist(readFileSync(plistPath, "utf8")) as Record<string, PlistValue>;
  return {
    outputs: [
      { path: join(root, LOCALES_FILE), text: localesConfig(config.locales) },
      { path: manifest, text: withLocaleManifest(readFileSync(manifest, "utf8")) },
      { path: plistPath, text: writePlist({ ...plist, CFBundleLocalizations: [...config.locales] }) },
    ],
  };
}
