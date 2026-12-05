import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseOptions } from "../plugin/options";
import { doctorNotifications } from "./notifications";
import { parsePlist } from "./plist";
import { runSetup } from "./setup";
import { readPluginEntry } from "./splash";

const fixture = join(import.meta.dirname, "__fixtures__/template");
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const setup = () => runSetup(root, parseOptions(readPluginEntry(root))).written;
const plist = () => parsePlist(read("ios/App/Info.plist")) as Record<string, unknown>;
const entitlements = () => parsePlist(read("ios/App/App.entitlements")) as Record<string, unknown>;
const manifest = () => read("android/app/src/main/AndroidManifest.xml");
const SERVICE = "android/app/src/main/java/dev/nitrorouter/fcm/NitroRouterMessagingService.kt";

/** Replaces the app's nitro-router/plugin/notifications entry, or removes it when `options` is undefined. */
function withNotifications(options: Record<string, unknown> | undefined) {
  const app = JSON.parse(read("app.json")) as { bundler: { plugins: unknown[] } };
  const plugins = app.bundler.plugins.filter(
    (entry) => !(Array.isArray(entry) && entry[0] === "nitro-router/plugin/notifications"),
  );
  if (options !== undefined) plugins.push(["nitro-router/plugin/notifications", options]);
  app.bundler.plugins = plugins;
  writeFileSync(join(root, "app.json"), JSON.stringify(app, null, 2));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-notifications-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("nitro-router setup: notifications", () => {
  test("iOS: the push entitlement, the background mode, provisional and the app delegate, idempotently", () => {
    withNotifications({ ios: { mode: "production", provisional: true } });
    setup();
    expect(entitlements()["aps-environment"]).toBe("production");
    expect(plist().UIBackgroundModes).toEqual(["remote-notification"]);
    expect(plist().NitroRouterNotifications).toEqual({ provisional: true });
    const delegate = read("ios/App/AppDelegate.swift");
    expect(delegate).toContain("final class AppDelegate: NitroRouterAppDelegate {");
    expect(delegate).toMatch(/^import NitroRouter$/m);
    expect(setup()).toEqual([]);
  });

  test("iOS: defaults to the development push environment and keeps other background modes", () => {
    const info = read("ios/App/Info.plist").replace(
      "</dict>\n</plist>",
      "\t<key>UIBackgroundModes</key>\n\t<array>\n\t\t<string>audio</string>\n\t</array>\n</dict>\n</plist>",
    );
    writeFileSync(join(root, "ios/App/Info.plist"), info);
    withNotifications({});
    setup();
    expect(entitlements()["aps-environment"]).toBe("development");
    expect(plist().UIBackgroundModes).toEqual(["audio", "remote-notification"]);
    expect(plist().NitroRouterNotifications).toEqual({ provisional: false });
  });

  test("Android: the permission, the alarm receiver and the channels, idempotently", () => {
    withNotifications({
      android: {
        channels: [
          { id: "messages", name: "Messages", importance: "high", description: "New messages" },
          { id: "digest", name: 'Daily "digest"' },
        ],
      },
    });
    setup();
    const text = manifest();
    expect(text).toContain('<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />');
    expect(text.indexOf("POST_NOTIFICATIONS")).toBeLessThan(text.indexOf("<application"));
    expect(text).toContain(
      '<receiver android:name="com.margelo.nitro.nitrorouter.NotificationAlarmReceiver" android:exported="false" />',
    );
    // A reboot clears every alarm: the boot receiver restores scheduled notifications.
    expect(text).toContain('<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />');
    expect(text).toContain('<receiver android:name="com.margelo.nitro.nitrorouter.NotificationBootReceiver"');
    expect(text).toContain('<action android:name="android.intent.action.BOOT_COMPLETED" />');
    // notifications-routing — begin
    // The devtools test push reaches it through adb; only the shell holds DUMP.
    expect(text).toContain(
      '<receiver android:name="com.margelo.nitro.nitrorouter.NotificationTestPushReceiver" android:exported="true" android:permission="android.permission.DUMP" />',
    );
    // notifications-routing — end
    expect(text).not.toContain("MESSAGING_EVENT");
    expect(JSON.parse(read("android/app/src/main/res/raw/nitro_router_notifications.json"))).toEqual({
      channels: [
        { id: "messages", name: "Messages", importance: "high", description: "New messages" },
        { id: "digest", name: 'Daily "digest"', importance: "default" },
      ],
    });
    expect(read("android/app/build.gradle.kts")).not.toContain("google-services");
    expect(existsSync(join(root, SERVICE))).toBe(false);
    expect(setup()).toEqual([]);
  });

  test("Android: provider fcm adds the messaging service and the google-services Gradle wiring", () => {
    withNotifications({ android: { provider: "fcm" } });
    setup();
    expect(manifest()).toContain('<service android:name="dev.nitrorouter.fcm.NitroRouterMessagingService"');
    expect(manifest()).toContain('<action android:name="com.google.firebase.MESSAGING_EVENT" />');
    expect(read(SERVICE)).toContain("class NitroRouterMessagingService : FirebaseMessagingService()");
    const app = read("android/app/build.gradle.kts");
    expect(app).toContain('  id("com.google.gms.google-services")');
    expect(app).toMatch(/implementation\("com\.google\.firebase:firebase-messaging:[\d.]+"\)/);
    expect(read("android/build.gradle.kts")).toMatch(
      /id\("com\.google\.gms\.google-services"\) version "[\d.]+" apply false/,
    );
    expect(setup()).toEqual([]);
  });

  test("turning FCM off removes its wiring, and removing the plugin removes the native settings", () => {
    withNotifications({ android: { provider: "fcm" } });
    setup();
    withNotifications({});
    setup();
    expect(manifest()).not.toContain("MESSAGING_EVENT");
    expect(read("android/app/build.gradle.kts")).not.toContain("google-services");
    expect(read("android/build.gradle.kts")).not.toContain("google-services");
    withNotifications(undefined);
    setup();
    expect(manifest()).not.toContain("POST_NOTIFICATIONS");
    expect(manifest()).not.toContain("NotificationAlarmReceiver");
    expect(entitlements()["aps-environment"]).toBeUndefined();
    expect(plist().UIBackgroundModes).toBeUndefined();
    expect(plist().NitroRouterNotifications).toBeUndefined();
  });

  test("does not repeat POST_NOTIFICATIONS that Live Activities already asked for", () => {
    const app = JSON.parse(read("app.json")) as { bundler: { plugins: [string, Record<string, unknown>][] } };
    app.bundler.plugins[0]![1].liveActivities = true;
    writeFileSync(join(root, "app.json"), JSON.stringify(app, null, 2));
    withNotifications({});
    setup();
    expect(manifest().match(/POST_NOTIFICATIONS"/g)).toHaveLength(1);
    expect(setup()).toEqual([]);
  });
});

describe("nitro-router doctor: notifications", () => {
  test("reports a missing google-services.json with FCM on, and nothing once it exists", () => {
    withNotifications({ android: { provider: "fcm" } });
    setup();
    expect(doctorNotifications(root)).toEqual([
      "android: FCM is on but android/app/google-services.json is missing; download it from the Firebase console.",
    ]);
    writeFileSync(join(root, "android/app/google-services.json"), "{}");
    expect(doctorNotifications(root)).toEqual([]);
  });

  test("reports each native setting setup has not written", () => {
    withNotifications({ ios: { mode: "development" } });
    expect(doctorNotifications(root)).toEqual([
      "ios: AppDelegate does not subclass NitroRouterAppDelegate.",
      'ios: the entitlements lack "aps-environment" = "development".',
      'ios: Info.plist lacks the "remote-notification" background mode.',
      "android: the manifest's notification permission and receiver do not match app.json.",
      "android: the notification channels file does not match app.json.",
    ]);
  });

  test("reports nothing without the notifications plugin", () => {
    expect(doctorNotifications(root)).toEqual([]);
  });
});
