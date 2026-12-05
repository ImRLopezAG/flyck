import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseOptions } from "../plugin/options";
import { doctorPermissions, usageStrings } from "./permissions";
import { parsePlist } from "./plist";
import { runSetup } from "./setup";
import { readPluginEntry } from "./splash";

const fixture = join(import.meta.dirname, "__fixtures__/template");
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const setup = () => runSetup(root, parseOptions(readPluginEntry(root))).written;
const plist = () => parsePlist(read("ios/App/Info.plist")) as Record<string, unknown>;
const manifest = () => read("android/app/src/main/AndroidManifest.xml");

/** Replaces the app's entry for `name`, or removes it when `options` is undefined. */
function withEntry(name: string, options: Record<string, unknown> | undefined) {
  const app = JSON.parse(read("app.json")) as { bundler: { plugins: unknown[] } };
  const plugins = app.bundler.plugins.filter((entry) => !(Array.isArray(entry) && entry[0] === name));
  if (options !== undefined) plugins.push([name, options]);
  app.bundler.plugins = plugins;
  writeFileSync(join(root, "app.json"), JSON.stringify(app, null, 2));
}
const withPermissions = (options: Record<string, unknown> | undefined) =>
  withEntry("nitro-router/plugin/permissions", options);

const ALL = {
  camera: "Scan codes",
  microphone: "Record clips",
  photos: "Pick a photo",
  contacts: "Invite friends",
  location: { whenInUse: "Find stores", always: "Alert you near a store" },
  notifications: true,
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-permissions-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("nitro-router setup: permissions", () => {
  test("iOS: writes each usage string into Info.plist, idempotently", () => {
    withPermissions(ALL);
    setup();
    expect(plist()).toMatchObject({
      NSCameraUsageDescription: "Scan codes",
      NSMicrophoneUsageDescription: "Record clips",
      NSPhotoLibraryUsageDescription: "Pick a photo",
      NSContactsUsageDescription: "Invite friends",
      NSLocationWhenInUseUsageDescription: "Find stores",
      NSLocationAlwaysAndWhenInUseUsageDescription: "Alert you near a store",
    });
    expect(plist().NitroRouterPermissions).toHaveLength(6);
    expect(setup()).toEqual([]);
  });

  test("Android: declares the permissions between markers before <application>, idempotently", () => {
    withPermissions(ALL);
    setup();
    const text = manifest();
    for (const name of [
      "CAMERA",
      "RECORD_AUDIO",
      "READ_MEDIA_IMAGES",
      "READ_MEDIA_VISUAL_USER_SELECTED",
      "READ_CONTACTS",
      "ACCESS_FINE_LOCATION",
      "ACCESS_COARSE_LOCATION",
      "ACCESS_BACKGROUND_LOCATION",
      "POST_NOTIFICATIONS",
    ]) {
      expect(text.match(new RegExp(`android.permission.${name}"`, "g"))).toHaveLength(1);
    }
    expect(text).toContain('android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32"');
    expect(text.indexOf("nitro-router permissions: end")).toBeLessThan(text.indexOf("<application"));
    expect(setup()).toEqual([]);
  });

  test("a changed or removed option updates only what setup owns", () => {
    const info = read("ios/App/Info.plist").replace(
      "</dict>\n</plist>",
      "\t<key>NSFaceIDUsageDescription</key>\n\t<string>Unlock</string>\n</dict>\n</plist>",
    );
    writeFileSync(join(root, "ios/App/Info.plist"), info);
    withPermissions(ALL);
    setup();
    withPermissions({ camera: "Scan receipts" });
    setup();
    expect(plist().NSCameraUsageDescription).toBe("Scan receipts");
    expect(plist()).not.toHaveProperty("NSMicrophoneUsageDescription");
    expect(plist()).not.toHaveProperty("NSLocationWhenInUseUsageDescription");
    expect(plist().NSFaceIDUsageDescription).toBe("Unlock");
    expect(manifest()).not.toContain("RECORD_AUDIO");
    expect(manifest()).toContain("android.permission.CAMERA");
    withPermissions(undefined);
    setup();
    expect(plist()).not.toHaveProperty("NSCameraUsageDescription");
    expect(plist()).not.toHaveProperty("NitroRouterPermissions");
    expect(plist().NSFaceIDUsageDescription).toBe("Unlock");
    expect(manifest()).not.toContain("nitro-router permissions");
    expect(setup()).toEqual([]);
  });

  test("the notifications plugin owns POST_NOTIFICATIONS when both are configured", () => {
    withEntry("nitro-router/plugin/notifications", {});
    withPermissions({ notifications: true });
    setup();
    expect(manifest().match(/android.permission.POST_NOTIFICATIONS"/g)).toHaveLength(1);
    expect(manifest()).not.toContain("nitro-router permissions");
    expect(setup()).toEqual([]);
  });

  test("keeps a permission the manifest already asks for from being asked twice", () => {
    const base = manifest().replace(
      '<uses-permission android:name="android.permission.INTERNET" />',
      '<uses-permission android:name="android.permission.INTERNET" />\n  <uses-permission android:name="android.permission.CAMERA" />',
    );
    writeFileSync(join(root, "android/app/src/main/AndroidManifest.xml"), base);
    withPermissions({ camera: "Scan", microphone: "Record" });
    setup();
    expect(manifest().match(/android.permission.CAMERA"/g)).toHaveLength(1);
    expect(manifest()).toContain("RECORD_AUDIO");
  });

  test("doctor reports missing usage strings and a stale manifest", () => {
    withPermissions({ camera: "Scan" });
    expect(doctorPermissions(root)).toEqual([
      "ios: Info.plist lacks NSCameraUsageDescription from app.json.",
      "android: the manifest's permissions do not match app.json.",
    ]);
    setup();
    expect(doctorPermissions(root)).toEqual([]);
    withPermissions(undefined);
    expect(doctorPermissions(root)).toEqual([]);
  });

  test("usage strings come from one function, the hook point for localized strings", () => {
    expect(usageStrings({ camera: "Scan", location: { whenInUse: "Find" } })).toEqual({
      NSCameraUsageDescription: "Scan",
      NSLocationWhenInUseUsageDescription: "Find",
    });
  });
});
