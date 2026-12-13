import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseOptions, readPluginEntry } from "flyck/cli-kit";
import { runSetup as coreSetup } from "../../test/setup";
import { readNotificationViews, withNotificationViewsInfo } from "./notificationViews";

const runSetup = (at: string) => coreSetup(at, parseOptions(readPluginEntry(at)));

const fixture = join(import.meta.dirname, "../../test/fixtures/template");
const pbxFixture = join(import.meta.dirname, "../../test/fixtures/xcode/project.pbxproj");
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};

const PHOTO = `import { createNotification, Image, Text, VStack } from "@flyck/notifications/notification";
export const Notification = createNotification("photo-message")({
  validateData: (data: { from: string; photo: string }) => data,
  content: ({ data }) => ({ title: data.from }),
  expanded: ({ data }) => <VStack><Text>{data.from}</Text><Image src={data.photo} height={120} /></VStack>,
});
`;
const PLAIN = `import { createNotification } from "@flyck/notifications/notification";
export const Notification = createNotification("new-message")({
  validateData: (data: { from: string }) => data,
  content: ({ data }) => ({ title: data.from }),
});
`;

function app(activity: Record<string, unknown> = {}) {
  const config = JSON.parse(read("app.json")) as { bundler: { plugins: unknown[] } };
  config.bundler.plugins = [
    ["flyck/plugin", { routesDirectory: "app", routeFileIgnorePattern: "(^|/)(modules|__tests__)(/|$)" }],
    ["@flyck/activity/plugin", activity],
  ];
  writeFileSync(join(root, "app.json"), JSON.stringify(config, null, 2));
}

const conventions = { routesDirectory: "app", routeFileIgnorePattern: "(^|/)(modules|__tests__)(/|$)" };

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-notification-views-"));
  cpSync(fixture, root, { recursive: true });
  mkdirSync(join(root, "ios/App.xcodeproj"));
  cpSync(pbxFixture, join(root, "ios/App.xcodeproj/project.pbxproj"));
  write("src/app/index.tsx", "");
  write("src/app/chats/photo-message.notification.tsx", PHOTO);
  write("src/app/chats/new-message.notification.tsx", PLAIN);
  write("src/app/chats/modules/draft.notification.tsx", "");
  app();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("notification views", () => {
  test("reads each notification file's id and whether it has an expanded view", () => {
    expect(readNotificationViews(root, conventions).map(({ id, expanded }) => ({ id, expanded }))).toEqual([
      { id: "new-message", expanded: false },
      { id: "photo-message", expanded: true },
    ]);
  });

  test("an id that doesn't match the file name fails", () => {
    write("src/app/chats/new-message.notification.tsx", PLAIN.replace('"new-message"', '"old-message"'));
    expect(() => readNotificationViews(root, conventions)).toThrow(
      'createNotification("old-message") should be createNotification("new-message")',
    );
  });

  test("the Info.plist names the content extension point and one category per view", () => {
    const info = withNotificationViewsInfo({}, ["photo-message"], undefined) as {
      NSExtension: { NSExtensionPointIdentifier: string; NSExtensionAttributes: Record<string, unknown> };
    };
    expect(info.NSExtension.NSExtensionPointIdentifier).toBe("com.apple.usernotifications.content-extension");
    expect(info.NSExtension.NSExtensionAttributes.UNNotificationExtensionCategory).toEqual([
      "flyck.view.photo-message",
    ]);
    expect(info.NSExtension.NSExtensionAttributes.UNNotificationExtensionDefaultContentHidden).toBe(true);
  });
});

describe("flyck setup: notification views", () => {
  test("adds one content extension with the shared renderer and the view controller", () => {
    runSetup(root);
    const pbxproj = read("ios/App.xcodeproj/project.pbxproj");
    expect(pbxproj).toContain("name = FlyckNotificationViews;");
    expect(pbxproj).toContain("PRODUCT_BUNDLE_IDENTIFIER = com.example.fixture.notification-views;");
    expect(pbxproj).toContain("-needed_framework");
    expect(read("ios/FlyckNotificationViews/FlyckLayoutRenderer.swift")).toContain("struct FlyckNodeView: View");
    expect(read("ios/FlyckNotificationViews/NotificationViewController.swift")).toContain(
      "UNNotificationContentExtension",
    );
    const info = read("ios/FlyckNotificationViews/Info.plist");
    expect(info).toContain("<string>flyck.view.photo-message</string>");
    expect(info).not.toContain("flyck.view.new-message");
    expect(info).not.toContain("FlyckAppGroup");
  });

  test("names the App Group when widgets have one, for layouts stored there", () => {
    app({ widgets: { appGroup: "group.com.example.fixture" } });
    runSetup(root);
    expect(read("ios/FlyckNotificationViews/Info.plist")).toContain("group.com.example.fixture");
    expect(read("ios/FlyckNotificationViews/FlyckNotificationViews.entitlements")).toContain(
      "group.com.example.fixture",
    );
  });

  test("writes nothing without an expanded view", () => {
    write("src/app/chats/photo-message.notification.tsx", PLAIN.replace(/new-message/g, "photo-message"));
    runSetup(root);
    expect(read("ios/App.xcodeproj/project.pbxproj")).not.toContain("FlyckNotificationViews");
  });
});
