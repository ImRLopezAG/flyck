import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseOptions } from "flyck/cli-kit";
import { doctorNotifications } from "./notifications";
import { parsePlist } from "flyck/cli-kit";
import { runSetup } from "../../test/setup";
import { readPluginEntry } from "flyck/cli-kit";

const fixture = join(import.meta.dirname, "../../test/fixtures/template");
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const setup = () => runSetup(root, parseOptions(readPluginEntry(root))).written;
const plist = () => parsePlist(read("ios/App/Info.plist")) as Record<string, unknown>;
const entitlements = () => parsePlist(read("ios/App/App.entitlements")) as Record<string, unknown>;
const manifest = () => read("android/app/src/main/AndroidManifest.xml");
const SERVICE = "android/app/src/main/java/dev/flyck/fcm/FlyckMessagingService.kt";

/** Replaces the app's @flyck/notifications/plugin entry, or removes it when `options` is undefined. */
function withNotifications(options: Record<string, unknown> | undefined) {
  const app = JSON.parse(read("app.json")) as { bundler: { plugins: unknown[] } };
  const plugins = app.bundler.plugins.filter(
    (entry) => !(Array.isArray(entry) && entry[0] === "@flyck/notifications/plugin"),
  );
  if (options !== undefined) plugins.push(["@flyck/notifications/plugin", options]);
  app.bundler.plugins = plugins;
  writeFileSync(join(root, "app.json"), JSON.stringify(app, null, 2));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-notifications-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("flyck setup: notifications", () => {
  test("iOS: the push entitlement, the background mode, provisional and the app delegate, idempotently", () => {
    withNotifications({ ios: { mode: "production", provisional: true } });
    setup();
    expect(entitlements()["aps-environment"]).toBe("production");
    expect(plist().UIBackgroundModes).toEqual(["remote-notification"]);
    expect(plist().FlyckNotifications).toEqual({ provisional: true });
    const delegate = read("ios/App/AppDelegate.swift");
    expect(delegate).toContain("final class AppDelegate: FlyckAppDelegate {");
    expect(delegate).toMatch(/^import Flyck$/m);
    expect(setup()).toEqual([]);
  });

  test("iOS: communication notifications add the entitlement and the message intent, and go when turned off", () => {
    const info = read("ios/App/Info.plist").replace(
      "</dict>\n</plist>",
      "\t<key>NSUserActivityTypes</key>\n\t<array>\n\t\t<string>ViewNote</string>\n\t</array>\n</dict>\n</plist>",
    );
    writeFileSync(join(root, "ios/App/Info.plist"), info);
    withNotifications({ ios: { communicationNotifications: true } });
    setup();
    expect(entitlements()["com.apple.developer.usernotifications.communication"]).toBe(true);
    expect(plist().NSUserActivityTypes).toEqual(["ViewNote", "INSendMessageIntent"]);
    expect(plist().FlyckNotifications).toEqual({ provisional: false, communicationNotifications: true });
    expect(doctorNotifications(root)).toEqual([]);
    expect(setup()).toEqual([]);

    withNotifications({});
    setup();
    expect(entitlements()).not.toHaveProperty("com.apple.developer.usernotifications.communication");
    expect(plist().NSUserActivityTypes).toEqual(["ViewNote"]);
    expect(plist().FlyckNotifications).toEqual({ provisional: false });
  });

  test("doctor: reports a missing communication entitlement", () => {
    withNotifications({});
    setup();
    withNotifications({ ios: { communicationNotifications: true } });
    expect(doctorNotifications(root)).toEqual(
      expect.arrayContaining([
        'ios: the entitlements lack "com.apple.developer.usernotifications.communication".',
        `ios: Info.plist's NSUserActivityTypes lacks "INSendMessageIntent".`,
      ]),
    );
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
    expect(plist().FlyckNotifications).toEqual({ provisional: false });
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
      '<receiver android:name="com.margelo.nitro.flyck_notifications.NotificationAlarmReceiver" android:exported="false" />',
    );
    // A reboot clears every alarm: the boot receiver restores scheduled notifications.
    expect(text).toContain('<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />');
    expect(text).toContain('<receiver android:name="com.margelo.nitro.flyck_notifications.NotificationBootReceiver"');
    expect(text).toContain('<action android:name="android.intent.action.BOOT_COMPLETED" />');
    // notifications-routing — begin
    // The devtools test push reaches it through adb; only the shell holds DUMP.
    expect(text).toContain(
      '<receiver android:name="com.margelo.nitro.flyck_notifications.NotificationTestPushReceiver" android:exported="true" android:permission="android.permission.DUMP" />',
    );
    // notifications-routing — end
    expect(text).not.toContain("MESSAGING_EVENT");
    expect(JSON.parse(read("android/app/src/main/res/raw/flyck_notifications.json"))).toEqual({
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
    expect(manifest()).toContain('<service android:name="dev.flyck.fcm.FlyckMessagingService"');
    expect(manifest()).toContain('<action android:name="com.google.firebase.MESSAGING_EVENT" />');
    expect(read(SERVICE)).toContain("class FlyckMessagingService : FirebaseMessagingService()");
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
    expect(plist().FlyckNotifications).toBeUndefined();
  });

  test("does not repeat POST_NOTIFICATIONS that Live Activities already asked for", () => {
    const app = JSON.parse(read("app.json")) as { bundler: { plugins: unknown[] } };
    app.bundler.plugins.push(["@flyck/activity/plugin", { liveActivities: true }]);
    writeFileSync(join(root, "app.json"), JSON.stringify(app, null, 2));
    withNotifications({});
    setup();
    expect(manifest().match(/POST_NOTIFICATIONS"/g)).toHaveLength(1);
    expect(setup()).toEqual([]);
  });
});

describe("flyck setup: notification views", () => {
  const LAYOUT = "android/app/src/main/res/layout/flyck_nv_text.xml";

  test("copies the RemoteViews layouts into the app, and removes them with the plugin", () => {
    withNotifications({});
    setup();
    expect(read(LAYOUT)).toContain("<TextView");
    expect(read("android/app/src/main/res/layout/flyck_nv_vstack.xml")).toContain('android:id="@+id/flyck_nv_root"');
    withNotifications(undefined);
    setup();
    expect(existsSync(join(root, LAYOUT))).toBe(false);
  });

  test("notes that expanded views need the activity plugin for the iOS content extension", () => {
    withNotifications({});
    const file = join(root, "src/routes/chats/photo.notification.tsx");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(
      file,
      'export const Notification = createNotification("photo")({ validateData: (d: object) => d, content: () => ({ title: "x" }), expanded: () => null });\n',
    );
    const notes = runSetup(root, parseOptions(readPluginEntry(root))).notes;
    expect(notes.some((note) => note.includes('"@flyck/activity/plugin"'))).toBe(true);
  });
});

describe("flyck doctor: notifications", () => {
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
      "ios: AppDelegate does not subclass FlyckAppDelegate.",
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
