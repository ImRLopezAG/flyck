import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { MapsOptions } from "./index";

/**
 * Opt-in checks and native setup for the hardware modules: Bluetooth, NFC and maps. Kept free of
 * `flyck/cli-kit` so the bundler plugin loads without the CLI.
 */

const PERMISSIONS = "@flyck/permissions/plugin";
export const ANDROID_MANIFEST = "android/app/src/main/AndroidManifest.xml";
export const MAPS_KEY_META_DATA = "com.google.android.geo.API_KEY";
const START = "<!-- flyck device maps: begin -->";
const END = "<!-- flyck device maps: end -->";

/** The options of the `@flyck/permissions/plugin` entry, or undefined when it is not listed. */
function permissionsEntry(root: string): Record<string, unknown> | undefined {
  const app = JSON.parse(readFileSync(join(root, "app.json"), "utf8")) as { bundler?: { plugins?: unknown } };
  const plugins = app.bundler?.plugins;
  if (!Array.isArray(plugins)) return undefined;
  for (const entry of plugins) {
    if (entry === PERMISSIONS) return {};
    if (Array.isArray(entry) && entry[0] === PERMISSIONS)
      return typeof entry[1] === "object" && entry[1] !== null ? (entry[1] as Record<string, unknown>) : {};
  }
  return undefined;
}

/** The Android Maps key the options give, read from the environment for `androidApiKeyEnv`. */
export function mapsApiKey(
  maps: MapsOptions | undefined,
  env: Record<string, string | undefined> = process.env,
): { key?: string; missingEnv?: string } {
  if (maps?.androidApiKey !== undefined) return { key: maps.androidApiKey };
  if (maps?.androidApiKeyEnv !== undefined) {
    const value = env[maps.androidApiKeyEnv];
    return value === undefined || value.trim() === "" ? { missingEnv: maps.androidApiKeyEnv } : { key: value };
  }
  return {};
}

/**
 * What linking the hardware modules in `target` still lacks: errors that fail `flyck prepare`
 * (a usage string or provider key the module can't run without) and warnings.
 */
export function hardwareChecks(
  root: string,
  maps: MapsOptions | undefined,
  target: readonly string[],
  env: Record<string, string | undefined> = process.env,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const permissions = target.includes("bluetooth") || target.includes("nfc") ? permissionsEntry(root) : undefined;
  for (const [module, what] of [
    ["bluetooth", "Bluetooth"],
    ["nfc", "NFC"],
  ] as const) {
    const usage = permissions?.[module];
    if (!target.includes(module) || (typeof usage === "string" && usage.trim() !== "")) continue;
    errors.push(
      `"${module}" is linked, but ${PERMISSIONS} has no "${module}" usage string. Add one saying why the app uses ${what}; ` +
        `iOS ends an app that uses ${what} without it, and flyck setup declares the Android permissions from it.`,
    );
  }
  const hasAndroid = existsSync(join(root, "android"));
  if (target.includes("maps") && hasAndroid) {
    const { key, missingEnv } = mapsApiKey(maps, env);
    if (missingEnv !== undefined)
      warnings.push(`"maps.androidApiKeyEnv" names ${missingEnv}, which is not set here; flyck setup needs it.`);
    else if (key === undefined)
      errors.push(
        `"maps" is linked, but Android's Google Maps SDK needs an API key. Set "maps": { "androidApiKeyEnv": "GOOGLE_MAPS_API_KEY" } ` +
          `(or "androidApiKey") in the @flyck/device/plugin options.`,
      );
  }
  if (maps !== undefined && !target.includes("maps"))
    warnings.push(`the "maps" option is set but the maps module is not linked, so it does nothing.`);
  return { errors, warnings };
}

const escapeXml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** AndroidManifest.xml with the Maps key as `<application>` meta-data between markers, or without them. */
export function withMapsKey(manifest: string, key: string | undefined): string {
  const cleaned = manifest.replace(
    /\n?[ \t]*<!-- flyck device maps: begin -->[\s\S]*?<!-- flyck device maps: end -->/g,
    "",
  );
  if (key === undefined) return cleaned;
  if (!cleaned.includes("</application>")) throw new Error("AndroidManifest.xml has no </application>.");
  const line = `    <meta-data android:name="${MAPS_KEY_META_DATA}" android:value="${escapeXml(key)}" />`;
  return cleaned.replace("</application>", `    ${START}\n${line}\n    ${END}\n  </application>`);
}

/**
 * The `flyck setup` step for maps: writes the Android key when the maps module is linked and a key
 * is configured, and removes what it wrote otherwise. A key named by `androidApiKeyEnv` that is not
 * set fails, so a build never ships without one.
 */
export function setupMaps(
  root: string,
  maps: MapsOptions | undefined,
  linked: boolean,
  env: Record<string, string | undefined> = process.env,
): { written: string[]; notes: string[] } {
  const path = join(root, ANDROID_MANIFEST);
  if (!existsSync(path)) return { written: [], notes: [] };
  const { key, missingEnv } = linked ? mapsApiKey(maps, env) : {};
  if (missingEnv !== undefined)
    throw new Error(`@flyck/device/plugin: set ${missingEnv} to the Google Maps API key, then run flyck setup again.`);
  const current = readFileSync(path, "utf8");
  const next = withMapsKey(current, key);
  if (next === current) return { written: [], notes: [] };
  writeFileSync(path, next);
  const notes =
    key !== undefined && maps?.androidApiKeyEnv !== undefined
      ? [
          `android: the Maps key from ${maps.androidApiKeyEnv} is in ${ANDROID_MANIFEST}; keep it restricted to the app's package and signing certificate.`,
        ]
      : [];
  return { written: [path], notes };
}

/** What differs between the maps options and the Android manifest. */
export function doctorMaps(
  root: string,
  maps: MapsOptions | undefined,
  linked: boolean,
  env: Record<string, string | undefined> = process.env,
): string[] {
  const path = join(root, ANDROID_MANIFEST);
  if (!existsSync(path)) return [];
  const manifest = readFileSync(path, "utf8");
  const { key, missingEnv } = linked ? mapsApiKey(maps, env) : {};
  if (missingEnv !== undefined) return [`android: ${missingEnv} is not set, so the Maps key can't be checked.`];
  if (linked && key === undefined) return ["android: maps is linked without a Google Maps API key."];
  return withMapsKey(manifest, key) === manifest
    ? []
    : ["android: the Maps key in the manifest differs from app.json; run flyck setup."];
}
