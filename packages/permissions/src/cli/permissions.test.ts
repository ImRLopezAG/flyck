import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseOptions } from "flyck/cli-kit";
import { androidPermissionNames, doctorPermissions, NFC_ENTITLEMENT, withNfcEntitlement } from "./permissions";
import { parsePlist, writePlist } from "flyck/cli-kit";
import { runSetup } from "../../test/setup";
import { readPluginEntry } from "flyck/cli-kit";

const fixture = join(import.meta.dirname, "../../test/fixtures/template");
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
  withEntry("@flyck/permissions/plugin", options);

const ALL = {
  camera: "Scan codes",
  microphone: "Record clips",
  photos: "Pick a photo",
  contacts: "Invite friends",
  location: { whenInUse: "Find stores", always: "Alert you near a store" },
  notifications: true,
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-permissions-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("flyck setup: permissions", () => {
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
    expect(plist().FlyckPermissions).toHaveLength(6);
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
    expect(text.indexOf("flyck permissions: end")).toBeLessThan(text.indexOf("<application"));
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
    expect(plist()).not.toHaveProperty("FlyckPermissions");
    expect(plist().NSFaceIDUsageDescription).toBe("Unlock");
    expect(manifest()).not.toContain("flyck permissions");
    expect(setup()).toEqual([]);
  });

  test("the notifications plugin owns POST_NOTIFICATIONS when both are configured", () => {
    withEntry("@flyck/notifications/plugin", {});
    withPermissions({ notifications: true });
    setup();
    expect(manifest().match(/android.permission.POST_NOTIFICATIONS"/g)).toHaveLength(1);
    expect(manifest()).not.toContain("flyck permissions");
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

  test("Bluetooth: declares the usage string and nearby-devices permissions only when opted in", () => {
    withPermissions({ camera: "Scan" });
    setup();
    expect(manifest()).not.toContain("BLUETOOTH");
    expect(plist()).not.toHaveProperty("NSBluetoothAlwaysUsageDescription");
    withPermissions({ bluetooth: "Pair your heart-rate strap" });
    setup();
    expect(plist().NSBluetoothAlwaysUsageDescription).toBe("Pair your heart-rate strap");
    const text = manifest();
    expect(text).toContain('android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation"');
    expect(text).toContain('android.permission.BLUETOOTH_CONNECT"');
    expect(text).toContain('android.permission.BLUETOOTH" android:maxSdkVersion="30"');
    expect(text).toContain('android.permission.ACCESS_FINE_LOCATION" android:maxSdkVersion="30"');
    expect(text).toContain('<uses-feature android:name="android.hardware.bluetooth_le" android:required="false" />');
    expect(setup()).toEqual([]);
    withPermissions(undefined);
    setup();
    expect(manifest()).not.toContain("BLUETOOTH");
    expect(plist()).not.toHaveProperty("NSBluetoothAlwaysUsageDescription");
  });

  test("Bluetooth with location keeps location's unrestricted precise permission", () => {
    const names = androidPermissionNames({ bluetooth: "Pair", location: { whenInUse: "Find" } }, false);
    const fine = names.filter(({ name }) => name === "android.permission.ACCESS_FINE_LOCATION");
    expect(fine).toEqual([{ name: "android.permission.ACCESS_FINE_LOCATION" }]);
  });

  test("NFC: declares the usage string, entitlement and optional feature, and removes them when dropped", () => {
    withPermissions({ nfc: "Read your transit card" });
    const written = setup();
    expect(plist().NFCReaderUsageDescription).toBe("Read your transit card");
    const entitlements = join(root, "ios/App/App.entitlements");
    expect(written).toContain(entitlements);
    // Other setup steps (associated domains) share the file; only the NFC key is this step's.
    expect(parsePlist(readFileSync(entitlements, "utf8"))).toMatchObject({ [NFC_ENTITLEMENT]: ["TAG"] });
    expect(manifest()).toContain('android.permission.NFC"');
    expect(manifest()).toContain('<uses-feature android:name="android.hardware.nfc" android:required="false" />');
    expect(doctorPermissions(root)).toEqual([]);
    expect(setup()).toEqual([]);
    withPermissions({ camera: "Scan" });
    setup();
    expect(existsSync(entitlements)).toBe(true);
    expect(parsePlist(readFileSync(entitlements, "utf8"))).not.toHaveProperty(NFC_ENTITLEMENT);
    expect(manifest()).not.toContain("android.permission.NFC");
  });

  test("the NFC entitlement drops the NDEF format App Store builds refuse and keeps others", () => {
    expect(withNfcEntitlement({ [NFC_ENTITLEMENT]: ["NDEF", "PACE"], other: true }, true)).toEqual({
      [NFC_ENTITLEMENT]: ["PACE", "TAG"],
      other: true,
    });
    expect(withNfcEntitlement({ [NFC_ENTITLEMENT]: ["TAG"], other: true }, false)).toEqual({ other: true });
  });

  test.each([["PACE"], ["TAG", "PACE"]])("preserves existing NFC formats starting with %s", (...formats) => {
    const path = join(root, "ios/App/App.entitlements");
    writeFileSync(path, writePlist({ [NFC_ENTITLEMENT]: formats }));
    withPermissions({ nfc: "Read a tag" });
    setup();
    expect(setup()).toEqual([]);
    withPermissions({});
    setup();
    expect(parsePlist(readFileSync(path, "utf8"))).toMatchObject({ [NFC_ENTITLEMENT]: formats });
  });

  test("doctor reports a missing NFC entitlement", () => {
    withPermissions({ nfc: "Read a tag" });
    expect(doctorPermissions(root)).toContain(
      `ios: the entitlements lack ${NFC_ENTITLEMENT} with "TAG"; run flyck setup.`,
    );
  });
});
