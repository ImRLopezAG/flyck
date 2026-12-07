import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseActivity } from "../plugin/activity";
import { parseOptions } from "../plugin/options";
import { parsePlist } from "../cli-kit/plist";
import { readSetupOptions } from "./entries";
import { runSetup } from "./setup";
import { readPluginEntry } from "./splash";

const fixture = join(import.meta.dirname, "__fixtures__/template");
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const setup = () => runSetup(root, readSetupOptions(root, parseOptions(readPluginEntry(root)))).written;
const MANIFEST = "android/app/src/main/AndroidManifest.xml";
const SHORTCUTS = "android/app/src/main/res/xml/flyck_shortcuts.xml";

function withActivity(options: Record<string, unknown>) {
  const app = JSON.parse(read("app.json")) as { bundler: { plugins: unknown[] } };
  const entry = app.bundler.plugins.find(
    (plugin): plugin is [string, Record<string, unknown>] =>
      Array.isArray(plugin) && plugin[0] === "flyck/plugin/activity",
  );
  if (entry === undefined) app.bundler.plugins.push(["flyck/plugin/activity", options]);
  else Object.assign(entry[1], options);
  writeFileSync(join(root, "app.json"), JSON.stringify(app, null, 2));
}

function withShortcuts(shortcuts: unknown[]) {
  withActivity({ shortcuts });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-shortcuts-"));
  cpSync(fixture, root, { recursive: true });
  writeFileSync(
    join(root, "android/app/build.gradle.kts"),
    'android {\n  defaultConfig {\n    applicationId = "com.example.fixture"\n  }\n}\n',
  );
  withShortcuts([
    { id: "new-note", title: "New note", icon: { ios: "square.and.pencil", android: "ic_edit" }, to: "/notes/new" },
    { id: "inbox", title: "Inbox & more", to: "/inbox" },
  ]);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("flyck setup: shortcuts", () => {
  test("writes static shortcuts to Info.plist and shortcuts.xml, and a second run changes nothing", () => {
    setup();
    const plist = parsePlist(read("ios/App/Info.plist")) as Record<string, unknown>;
    expect(plist.UIApplicationShortcutItems).toEqual([
      {
        UIApplicationShortcutItemType: "new-note",
        UIApplicationShortcutItemTitle: "New note",
        UIApplicationShortcutItemIconSymbolName: "square.and.pencil",
        UIApplicationShortcutItemUserInfo: { href: "/notes/new", owner: "flyck" },
      },
      {
        UIApplicationShortcutItemType: "inbox",
        UIApplicationShortcutItemTitle: "Inbox & more",
        UIApplicationShortcutItemUserInfo: { href: "/inbox", owner: "flyck" },
      },
    ]);
    expect(plist.NSUserActivityTypes).toEqual(["dev.flyck.route", "dev.flyck.window"]);
    const xml = read(SHORTCUTS);
    expect(xml).toContain('android:shortcutId="new-note"');
    expect(xml).toContain('android:icon="@drawable/ic_edit"');
    expect(xml).toContain(
      '<intent android:action="dev.flyck.SHORTCUT" android:targetPackage="com.example.fixture" android:targetClass="com.example.fixture.MainActivity">',
    );
    expect(xml).toContain('<extra android:name="href" android:value="/notes/new" />');
    expect(read("android/app/src/main/res/values/flyck_shortcuts.xml")).toContain(
      '<string name="flyck_shortcuts_new_note">New note</string>',
    );
    const manifest = read(MANIFEST);
    expect(manifest).toContain(
      '<meta-data android:name="android.app.shortcuts" android:resource="@xml/flyck_shortcuts" />',
    );
    expect(manifest.indexOf("android.app.shortcuts")).toBeLessThan(manifest.indexOf("</activity>"));
    expect(setup()).toEqual([]);
  });

  test("keeps the app's own shortcut items and replaces only its own", () => {
    setup();
    writeFileSync(
      join(root, "ios/App/Info.plist"),
      read("ios/App/Info.plist").replace(
        "<key>UIApplicationShortcutItems</key>\n\t<array>\n",
        "<key>UIApplicationShortcutItems</key>\n\t<array>\n\t\t<dict>\n\t\t\t<key>UIApplicationShortcutItemType</key>\n\t\t\t<string>own</string>\n\t\t\t<key>UIApplicationShortcutItemTitle</key>\n\t\t\t<string>Own</string>\n\t\t</dict>\n",
      ),
    );
    withShortcuts([{ id: "inbox", title: "Inbox", to: "/inbox" }]);
    setup();
    const items = (
      parsePlist(read("ios/App/Info.plist")) as {
        UIApplicationShortcutItems: { UIApplicationShortcutItemType: string }[];
      }
    ).UIApplicationShortcutItems;
    expect(items.map((item) => item.UIApplicationShortcutItemType)).toEqual(["own", "inbox"]);
  });

  test("removing every shortcut removes the manifest entry and the plist items", () => {
    withShortcuts([]);
    setup();
    const without = read(MANIFEST);
    withShortcuts([{ id: "inbox", title: "Inbox", to: "/inbox" }]);
    setup();
    withShortcuts([]);
    setup();
    expect(read(MANIFEST)).toBe(without);
    expect(
      (parsePlist(read("ios/App/Info.plist")) as Record<string, unknown>).UIApplicationShortcutItems,
    ).toBeUndefined();
  });

  test("lists the static hrefs for the app to trust, and escapes titles for Android resources", () => {
    withShortcuts([{ id: "say", title: `Say "hi" it's @home`, to: "/notes/it's" }]);
    setup();
    const values = read("android/app/src/main/res/values/flyck_shortcuts.xml");
    expect(values).toContain(`<string name="flyck_shortcuts_say">Say \\"hi\\" it\\'s @home</string>`);
    expect(values).toContain(`<item>/notes/it\\'s</item>`);
    expect(read(SHORTCUTS)).toContain(`<extra android:name="href" android:value="/notes/it&apos;s" />`);
  });

  test("escapes a title starting with @ so Android does not read it as a resource", () => {
    withShortcuts([{ id: "home", title: "@home", to: "/" }]);
    setup();
    expect(read("android/app/src/main/res/values/flyck_shortcuts.xml")).toContain(">\\@home</string>");
  });

  test("rejects ids that would name the same Android resource", () => {
    expect(() =>
      parseActivity({
        shortcuts: [
          { id: "new-note", title: "A", to: "/a" },
          { id: "new_note", title: "B", to: "/b" },
        ],
      }),
    ).toThrow('shortcuts[1].id "new_note" names the same Android resource as "new-note".');
  });

  test("rejects a shortcut whose target is not an app path", () => {
    expect(() => parseActivity({ shortcuts: [{ id: "x", title: "X", to: "https://evil.com" }] })).toThrow(
      'shortcuts[0].to must be an app path such as "/notes/new".',
    );
    expect(() => parseActivity({ shortcuts: [{ id: "x", title: "X", to: "//evil.com" }] })).toThrow();
  });
});
