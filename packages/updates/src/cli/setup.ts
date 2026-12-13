import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { iosAppFolder, parsePlist, readAppEntry, writePlist, type Output, type PlistValue } from "flyck/cli-kit";
import { parseUpdatesOptions, type UpdatesPluginOptions } from "../plugin/options";

export const MANIFEST = "android/app/src/main/AndroidManifest.xml";
export const START = "<!-- flyck updates: begin -->";
export const END = "<!-- flyck updates: end -->";
export const PLIST_KEYS = [
  "FlyckUpdatesURL",
  "FlyckUpdatesPublicKey",
  "FlyckUpdatesRuntimeVersion",
  "FlyckUpdatesSchemaVersion",
] as const;

/** The plugin's options from app.json, or undefined when the plugin is not listed. */
export function readUpdatesEntry(root: string): UpdatesPluginOptions | undefined {
  const entry = readAppEntry(root, "@flyck/updates/plugin");
  return entry === undefined ? undefined : parseUpdatesOptions(entry);
}

const escapeXml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The manifest URL for one platform, with `{platform}` replaced. */
export const platformUrl = (url: string, platform: "ios" | "android") => url.replaceAll("{platform}", platform);

/** AndroidManifest.xml with the update settings as `<application>` meta-data between markers. */
export function withUpdatesMetaData(manifest: string, options: UpdatesPluginOptions | undefined): string {
  const cleaned = manifest.replace(/\n?[ \t]*<!-- flyck updates: begin -->[\s\S]*?<!-- flyck updates: end -->/g, "");
  if (options === undefined) return cleaned;
  const entries: [string, string | undefined][] = [
    ["dev.flyck.updates.URL", options.url === undefined ? undefined : platformUrl(options.url, "android")],
    ["dev.flyck.updates.PUBLIC_KEY", options.publicKey],
    [
      "dev.flyck.updates.SCHEMA_VERSION",
      options.schemaVersion === undefined ? undefined : `schema-${options.schemaVersion}`,
    ],
    ["dev.flyck.updates.RUNTIME_VERSION", options.runtimeVersion],
  ];
  const lines = entries
    .filter((entry): entry is [string, string] => entry[1] !== undefined)
    .map(([name, value]) => `    <meta-data android:name="${name}" android:value="${escapeXml(value)}" />`);
  if (!cleaned.includes("</application>")) throw new Error("AndroidManifest.xml has no </application>.");
  return cleaned.replace("</application>", `  ${START}\n${lines.join("\n")}\n    ${END}\n  </application>`);
}

/** Info.plist with the update settings, removing ones the options no longer set. */
export function withUpdatesPlist(
  plist: Record<string, PlistValue>,
  options: UpdatesPluginOptions | undefined,
): Record<string, PlistValue> {
  const next = { ...plist };
  for (const key of PLIST_KEYS) delete next[key];
  if (options === undefined) return next;
  if (options.url !== undefined) next.FlyckUpdatesURL = platformUrl(options.url, "ios");
  if (options.publicKey !== undefined) next.FlyckUpdatesPublicKey = options.publicKey;
  if (options.runtimeVersion !== undefined) next.FlyckUpdatesRuntimeVersion = options.runtimeVersion;
  if (options.schemaVersion !== undefined) next.FlyckUpdatesSchemaVersion = options.schemaVersion;
  return next;
}

export function planUpdates(root: string): { outputs: Output[] } {
  const options = readUpdatesEntry(root);
  const outputs: Output[] = [];
  const manifest = join(root, MANIFEST);
  if (existsSync(manifest)) {
    outputs.push({ path: manifest, text: withUpdatesMetaData(readFileSync(manifest, "utf8"), options) });
  }
  if (existsSync(join(root, "ios"))) {
    const path = join(iosAppFolder(root), "Info.plist");
    const plist = parsePlist(readFileSync(path, "utf8")) as Record<string, PlistValue>;
    outputs.push({ path, text: writePlist(withUpdatesPlist(plist, options)) });
  }
  return { outputs };
}

export function doctorUpdates(root: string): string[] {
  return planUpdates(root)
    .outputs.filter((output) => "text" in output && readFileSync(output.path, "utf8") !== output.text)
    .map(
      (output) => `${output.path.slice(root.length + 1)}: the update settings differ from app.json; run flyck setup.`,
    );
}
