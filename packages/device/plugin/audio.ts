import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Native wiring for background audio playback, opted into with the `@flyck/device/plugin` option
 * `"audio": { "backgroundPlayback": true }`: iOS's `audio` background mode and Android's media
 * playback foreground service. Kept free of `flyck/cli-kit` so the bundler plugin loads without the CLI.
 */

export interface AudioOptions {
  /** Let opted-in players keep playing in the background with system controls. */
  backgroundPlayback?: boolean;
}

const NAME = "@flyck/device/plugin";
const ANDROID_MANIFEST = "android/app/src/main/AndroidManifest.xml";
export const AUDIO_SERVICE = "com.margelo.nitro.audio.FlyckAudioPlaybackService";
const PERMISSIONS_START = "<!-- flyck device audio permissions: begin -->";
const PERMISSIONS_END = "<!-- flyck device audio permissions: end -->";
const SERVICE_START = "<!-- flyck device audio service: begin -->";
const SERVICE_END = "<!-- flyck device audio service: end -->";
const AUDIO_PERMISSIONS = ["FOREGROUND_SERVICE", "FOREGROUND_SERVICE_MEDIA_PLAYBACK", "WAKE_LOCK"];

export function parseAudio(value: unknown): AudioOptions | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error(`${NAME}: "audio" must be an object such as { "backgroundPlayback": true }.`);
  const { backgroundPlayback, ...rest } = value as Record<string, unknown>;
  const unknown = Object.keys(rest);
  if (unknown.length > 0)
    throw new Error(`${NAME}: unknown option ${unknown.map((key) => `"audio.${key}"`).join(", ")}.`);
  if (backgroundPlayback !== undefined && typeof backgroundPlayback !== "boolean")
    throw new Error(`${NAME}: "audio.backgroundPlayback" must be true or false.`);
  return backgroundPlayback === undefined ? {} : { backgroundPlayback };
}

/** Problems with the audio options for the modules `target` links. */
export function audioChecks(audio: AudioOptions | undefined, target: readonly string[]): { warnings: string[] } {
  if (audio?.backgroundPlayback === true && !target.includes("audio"))
    return { warnings: [`"audio.backgroundPlayback" is set but the audio module is not linked, so it does nothing.`] };
  return { warnings: [] };
}

const marked = (start: string, end: string) =>
  new RegExp(
    `\\n?[ \\t]*${start.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?${end.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
    "g",
  );

/**
 * AndroidManifest.xml with the media playback service and its permissions between markers when
 * `enabled`, or without them. Android 14 requires the `mediaPlayback` service type and permission.
 */
export function withBackgroundAudio(manifest: string, enabled: boolean): string {
  const cleaned = manifest
    .replace(marked(PERMISSIONS_START, PERMISSIONS_END), "")
    .replace(marked(SERVICE_START, SERVICE_END), "");
  if (!enabled) return cleaned;
  const application = /^([ \t]*)<application\b/m.exec(cleaned);
  if (application === null || !cleaned.includes("</application>"))
    throw new Error("AndroidManifest.xml has no <application> element.");
  const outer = application[1]!;
  const permissions = [
    PERMISSIONS_START,
    ...AUDIO_PERMISSIONS.map((name) => `<uses-permission android:name="android.permission.${name}" />`),
    PERMISSIONS_END,
  ]
    .map((line) => `${outer}${line}\n`)
    .join("");
  const service = [
    SERVICE_START,
    `<service android:name="${AUDIO_SERVICE}" android:exported="false" android:foregroundServiceType="mediaPlayback" />`,
    SERVICE_END,
  ]
    .map((line) => `${outer}  ${line}\n`)
    .join("");
  const withPermissions = cleaned.slice(0, application.index) + permissions + cleaned.slice(application.index);
  const close = withPermissions.search(/^[ \t]*<\/application>/m);
  const at = close === -1 ? withPermissions.indexOf("</application>") : close;
  return withPermissions.slice(0, at) + service + withPermissions.slice(at);
}

const BACKGROUND_MODES = /<key>UIBackgroundModes<\/key>(\s*)(<array\s*\/>|<array>([\s\S]*?)<\/array>)/;

/** Whether Info.plist text lists the `audio` background mode. */
export function hasAudioBackgroundMode(plist: string): boolean {
  const match = BACKGROUND_MODES.exec(plist);
  return match?.[3] !== undefined && /<string>\s*audio\s*<\/string>/.test(match[3]);
}

/**
 * Info.plist text with `audio` among `UIBackgroundModes`. Only added: the app may play in the
 * background for its own reasons, and video Picture in Picture needs the same mode.
 */
export function withAudioBackgroundMode(plist: string): string {
  if (hasAudioBackgroundMode(plist)) return plist;
  const match = BACKGROUND_MODES.exec(plist);
  if (match !== null) {
    const indent = /\n([ \t]*)<key>UIBackgroundModes<\/key>/.exec(plist)?.[1] ?? "\t";
    const array = `<array>\n${indent}\t<string>audio</string>\n${indent}</array>`;
    if (match[3] === undefined) return plist.replace(BACKGROUND_MODES, `<key>UIBackgroundModes</key>$1${array}`);
    const inner = match[3].replace(/\s*$/, "");
    const replaced = `<key>UIBackgroundModes</key>${match[1]}<array>${inner}\n${indent}\t<string>audio</string>\n${indent}</array>`;
    return plist.replace(BACKGROUND_MODES, () => replaced);
  }
  const close = plist.lastIndexOf("</dict>");
  if (close === -1) throw new Error("Info.plist has no top-level <dict>.");
  const indent = /\n([ \t]*)<key>/.exec(plist)?.[1] ?? "\t";
  const entry = `${indent}<key>UIBackgroundModes</key>\n${indent}<array>\n${indent}\t<string>audio</string>\n${indent}</array>\n`;
  const lineStart = plist.lastIndexOf("\n", close) + 1;
  const at = plist.slice(lineStart, close).trim() === "" ? lineStart : close;
  return plist.slice(0, at) + entry + plist.slice(at);
}

/** The iOS app's Info.plist: the folder with its delegate, else one that isn't an extension's. */
export function iosInfoPlist(root: string): string | undefined {
  const ios = join(root, "ios");
  if (!existsSync(ios)) return undefined;
  const folders = readdirSync(ios, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(ios, entry.name, "Info.plist")))
    .map((entry) => join(ios, entry.name));
  const app =
    folders.find((folder) =>
      ["AppDelegate.swift", "SceneDelegate.swift"].some((file) => existsSync(join(folder, file))),
    ) ?? folders.find((folder) => !readFileSync(join(folder, "Info.plist"), "utf8").includes("<key>NSExtension</key>"));
  return app === undefined ? undefined : join(app, "Info.plist");
}

/**
 * The `flyck setup` step for audio: with background playback on and the audio module linked, it
 * adds the iOS `audio` background mode and the Android service and permissions; otherwise it takes
 * the Android block out again. The iOS mode stays, as other features may rely on it.
 */
export function setupAudio(
  root: string,
  audio: AudioOptions | undefined,
  linked: boolean,
): { written: string[]; notes: string[] } {
  const enabled = linked && audio?.backgroundPlayback === true;
  const written: string[] = [];
  const manifest = join(root, ANDROID_MANIFEST);
  if (existsSync(manifest)) {
    const current = readFileSync(manifest, "utf8");
    const next = withBackgroundAudio(current, enabled);
    if (next !== current) {
      writeFileSync(manifest, next);
      written.push(manifest);
    }
  }
  const plist = enabled ? iosInfoPlist(root) : undefined;
  if (plist !== undefined) {
    const current = readFileSync(plist, "utf8");
    const next = withAudioBackgroundMode(current);
    if (next !== current) {
      writeFileSync(plist, next);
      written.push(plist);
    }
  }
  return { written, notes: [] };
}

/** What differs between the audio options and the native projects. */
export function doctorAudio(root: string, audio: AudioOptions | undefined, linked: boolean): string[] {
  const enabled = linked && audio?.backgroundPlayback === true;
  const problems: string[] = [];
  const manifest = join(root, ANDROID_MANIFEST);
  if (existsSync(manifest)) {
    const text = readFileSync(manifest, "utf8");
    if (withBackgroundAudio(text, enabled) !== text)
      problems.push("android: the background audio service in the manifest differs from app.json; run flyck setup.");
  }
  const plist = enabled ? iosInfoPlist(root) : undefined;
  if (plist !== undefined && !hasAudioBackgroundMode(readFileSync(plist, "utf8")))
    problems.push('ios: background audio playback needs "audio" in UIBackgroundModes; run flyck setup.');
  return problems;
}

/** The marked blocks setup writes, so it can take them out once `@flyck/device` is uninstalled. */
export function audioOwnedBlocks(): { kind: "block"; file: string; start: string; end: string }[] {
  return [
    { kind: "block", file: ANDROID_MANIFEST, start: PERMISSIONS_START, end: PERMISSIONS_END },
    { kind: "block", file: ANDROID_MANIFEST, start: SERVICE_START, end: SERVICE_END },
  ];
}
