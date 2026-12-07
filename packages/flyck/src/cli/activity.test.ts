import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseOptions } from "../plugin/options";
import { parsePlist } from "../cli-kit/plist";
import { readSetupOptions } from "./entries";
import { runSetup } from "./setup";
import { readPluginEntry } from "./splash";

const fixture = join(import.meta.dirname, "__fixtures__/template");
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const setup = () => runSetup(root, readSetupOptions(root, parseOptions(readPluginEntry(root)))).written;
const plist = () => parsePlist(read("ios/App/Info.plist")) as Record<string, unknown>;
const entitlements = () => parsePlist(read("ios/App/App.entitlements")) as Record<string, unknown>;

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

/** `multiWindow` is a core option; the rest belong to the activity entry. */
function withOptions({ multiWindow, ...activity }: Record<string, unknown>) {
  if (multiWindow !== undefined) {
    const app = JSON.parse(read("app.json")) as { bundler: { plugins: [string, Record<string, unknown>][] } };
    app.bundler.plugins[0]![1].multiWindow = multiWindow;
    writeFileSync(join(root, "app.json"), JSON.stringify(app, null, 2));
  }
  if (Object.keys(activity).length > 0) withActivity(activity);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-activity-"));
  cpSync(fixture, root, { recursive: true });
  withOptions({ widgets: { appGroup: "group.com.example.fixture" }, liveActivities: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("flyck setup: widgets and Live Activities", () => {
  test("writes the App Group and NSSupportsLiveActivities, and a second run changes nothing", () => {
    setup();
    expect(plist().FlyckAppGroup).toBe("group.com.example.fixture");
    expect(plist().NSSupportsLiveActivities).toBe(true);
    expect(entitlements()["com.apple.security.application-groups"]).toEqual(["group.com.example.fixture"]);
    const manifest = read("android/app/src/main/AndroidManifest.xml");
    expect(manifest).toContain('<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />');
    expect(manifest.indexOf("POST_NOTIFICATIONS")).toBeLessThan(manifest.indexOf("<application"));
    expect(setup()).toEqual([]);
  });

  test("multiWindow turns on multiple scenes and keeps the scene configurations", () => {
    const manifest = [
      "\t<key>UIApplicationSceneManifest</key>",
      "\t<dict>",
      "\t\t<key>UIApplicationSupportsMultipleScenes</key>",
      "\t\t<false/>",
      "\t\t<key>UISceneConfigurations</key>",
      "\t\t<dict/>",
      "\t</dict>",
    ].join("\n");
    writeFileSync(
      join(root, "ios/App/Info.plist"),
      read("ios/App/Info.plist").replace("</dict>\n</plist>", `${manifest}\n</dict>\n</plist>`),
    );
    withOptions({ multiWindow: true });
    setup();
    expect(plist().UIApplicationSceneManifest).toEqual({
      UIApplicationSupportsMultipleScenes: true,
      UISceneConfigurations: {},
    });
    expect(setup()).toEqual([]);
  });

  test("replaces its own App Group and keeps one added by hand", () => {
    setup();
    writeFileSync(
      join(root, "ios/App/App.entitlements"),
      read("ios/App/App.entitlements").replace(
        "<string>group.com.example.fixture</string>",
        "<string>group.com.example.shared</string>\n\t\t<string>group.com.example.fixture</string>",
      ),
    );
    withOptions({ widgets: { appGroup: "group.com.example.widgets" } });
    setup();
    expect(entitlements()["com.apple.security.application-groups"]).toEqual([
      "group.com.example.shared",
      "group.com.example.widgets",
    ]);
  });

  test("turning Live Activities off removes the Android permissions it added", () => {
    setup();
    withOptions({ liveActivities: false });
    setup();
    expect(read("android/app/src/main/AndroidManifest.xml")).not.toContain("POST_NOTIFICATIONS");
  });
});
