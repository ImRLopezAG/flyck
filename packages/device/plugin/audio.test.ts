import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  AUDIO_SERVICE,
  audioOwnedBlocks,
  hasAudioBackgroundMode,
  withAudioBackgroundMode,
  withBackgroundAudio,
} from "./audio";
import { audioChecks, doctor, doctorAudio, generated, parseOptions, prepareModules, setup, setupAudio } from "./index";

const MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.INTERNET" />
  <application android:label="App">
    <activity android:name=".MainActivity" />
  </application>
</manifest>
`;

const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>CFBundleName</key>
\t<string>App</string>
</dict>
</plist>
`;

const packageRoot = new URL("..", import.meta.url).pathname;
const apps: string[] = [];
afterEach(() => {
  for (const root of apps.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** An app with native projects, linking `modules`, with the device plugin's `options`. */
function app(modules: string[], options: unknown, plist = PLIST): string {
  const root = mkdtempSync(join(tmpdir(), "flyck-device-audio-"));
  apps.push(root);
  mkdirSync(join(root, "node_modules/@flyck"), { recursive: true });
  symlinkSync(packageRoot, join(root, "node_modules/@flyck/device"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "app" }));
  writeFileSync(
    join(root, "app.json"),
    JSON.stringify({
      name: "App",
      modules: modules.map((name) => `node_modules/@flyck/device/${name}`),
      bundler: { plugins: [["@flyck/device/plugin", options]] },
    }),
  );
  mkdirSync(join(root, "android/app/src/main"), { recursive: true });
  writeFileSync(join(root, "android/app/src/main/AndroidManifest.xml"), MANIFEST);
  mkdirSync(join(root, "ios/App"), { recursive: true });
  writeFileSync(join(root, "ios/App/AppDelegate.swift"), "");
  writeFileSync(join(root, "ios/App/Info.plist"), plist);
  return root;
}

const read = (root: string, path: string) => readFileSync(join(root, path), "utf8");
const runSetup = (root: string) => setup.find((step) => step.name === "device audio")!.run(root);

describe("audio options", () => {
  it("parses the audio section and rejects anything else", () => {
    expect(parseOptions({ audio: { backgroundPlayback: true } })).toEqual({
      modules: "auto",
      strict: false,
      audio: { backgroundPlayback: true },
    });
    expect(parseOptions({ modules: ["audio"], audio: {} }).audio).toEqual({});
    expect(() => parseOptions({ audio: true })).toThrow(/"audio" must be an object/);
    expect(() => parseOptions({ audio: { backgroundPlayback: "yes" } })).toThrow(/must be true or false/);
    expect(() => parseOptions({ audio: { lockScreen: true } })).toThrow(/unknown option "audio.lockScreen"/);
  });

  it("warns when background playback is on but the audio module is not linked", () => {
    expect(audioChecks({ backgroundPlayback: true }, ["maps"]).warnings).toHaveLength(1);
    expect(audioChecks({ backgroundPlayback: true }, ["audio"]).warnings).toEqual([]);
    expect(audioChecks(undefined, []).warnings).toEqual([]);
  });

  it("prepare prints the warning", () => {
    const root = app([], { modules: [], audio: { backgroundPlayback: true } });
    const result = prepareModules(root, { check: true });
    expect(result.lines.join("\n")).toMatch(/audio.backgroundPlayback" is set but the audio module is not linked/);
  });
});

describe("Android manifest", () => {
  it("adds the media playback service and its permissions between markers, once", () => {
    const next = withBackgroundAudio(MANIFEST, true);
    expect(withBackgroundAudio(next, true)).toBe(next);
    for (const permission of ["FOREGROUND_SERVICE", "FOREGROUND_SERVICE_MEDIA_PLAYBACK", "WAKE_LOCK"])
      expect(next).toContain(`<uses-permission android:name="android.permission.${permission}" />`);
    expect(next).toContain(
      `<service android:name="${AUDIO_SERVICE}" android:exported="false" android:foregroundServiceType="mediaPlayback" />`,
    );
    // Permissions sit outside <application>; the service inside it.
    expect(next.indexOf("FOREGROUND_SERVICE_MEDIA_PLAYBACK")).toBeLessThan(next.indexOf("<application"));
    expect(next.indexOf(AUDIO_SERVICE)).toBeGreaterThan(next.indexOf("<application"));
    expect(next.indexOf(AUDIO_SERVICE)).toBeLessThan(next.indexOf("</application>"));
  });

  it("removes exactly what it added", () => {
    expect(withBackgroundAudio(withBackgroundAudio(MANIFEST, true), false)).toBe(MANIFEST);
    expect(withBackgroundAudio(MANIFEST, false)).toBe(MANIFEST);
  });

  it("names its blocks for removal once the package is uninstalled", () => {
    const next = withBackgroundAudio(MANIFEST, true);
    const blocks = generated("/app");
    expect(blocks).toEqual(audioOwnedBlocks());
    for (const block of blocks) {
      expect(next).toContain(block.start);
      expect(next).toContain(block.end);
    }
  });
});

describe("iOS Info.plist", () => {
  it("inserts the background mode inside a compact root dictionary", () => {
    const result = withAudioBackgroundMode("<plist><dict><key>Name</key><string>App</string></dict></plist>");
    expect(result).toMatch(/^<plist><dict>.*<string>App<\/string>\s*<key>UIBackgroundModes<\/key>/);
    expect(result).toMatch(/<\/array>\s*<\/dict><\/plist>$/);
  });

  it("adds the audio background mode, keeping other modes, once", () => {
    const added = withAudioBackgroundMode(PLIST);
    expect(hasAudioBackgroundMode(PLIST)).toBe(false);
    expect(hasAudioBackgroundMode(added)).toBe(true);
    expect(withAudioBackgroundMode(added)).toBe(added);
    expect(added).toContain(
      "\t<key>UIBackgroundModes</key>\n\t<array>\n\t\t<string>audio</string>\n\t</array>\n</dict>",
    );

    const fetch = PLIST.replace(
      "</dict>",
      "\t<key>UIBackgroundModes</key>\n\t<array>\n\t\t<string>fetch</string>\n\t</array>\n</dict>",
    );
    const both = withAudioBackgroundMode(fetch);
    expect(both).toContain("<string>fetch</string>\n\t\t<string>audio</string>\n\t</array>");
    expect(both.match(/UIBackgroundModes/g)).toHaveLength(1);

    const empty = PLIST.replace("</dict>", "\t<key>UIBackgroundModes</key>\n\t<array/>\n</dict>");
    expect(hasAudioBackgroundMode(withAudioBackgroundMode(empty))).toBe(true);
  });
});

describe("setup and doctor", () => {
  it("does nothing without the option", () => {
    const root = app(["audio"], { modules: ["audio"] });
    expect(runSetup(root).written).toEqual([]);
    expect(doctorAudio(root, undefined, true)).toEqual([]);
  });

  it("writes both platforms when on and linked, and doctor then agrees", () => {
    const root = app(["audio"], { modules: ["audio"], audio: { backgroundPlayback: true } });
    expect(doctor[0]!(root)).toHaveLength(2);
    const { written } = runSetup(root);
    expect(written).toHaveLength(2);
    expect(read(root, "android/app/src/main/AndroidManifest.xml")).toContain(AUDIO_SERVICE);
    expect(hasAudioBackgroundMode(read(root, "ios/App/Info.plist"))).toBe(true);
    expect(doctor[0]!(root)).toEqual([]);
    expect(runSetup(root).written).toEqual([]);
  });

  it("removes the Android block once turned off, and keeps the iOS mode other features may use", () => {
    const root = app(["audio"], { modules: ["audio"], audio: { backgroundPlayback: true } });
    runSetup(root);
    const off = setupAudio(root, { backgroundPlayback: false }, true);
    expect(off.written).toEqual([join(root, "android/app/src/main/AndroidManifest.xml")]);
    expect(read(root, "android/app/src/main/AndroidManifest.xml")).toBe(MANIFEST);
    expect(hasAudioBackgroundMode(read(root, "ios/App/Info.plist"))).toBe(true);
  });

  it("writes nothing while the audio module is not linked", () => {
    const root = app([], { modules: [], audio: { backgroundPlayback: true } });
    expect(runSetup(root).written).toEqual([]);
  });
});
