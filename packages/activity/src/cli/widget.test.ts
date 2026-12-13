import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseOptions, parsePlist, readPluginEntry } from "flyck/cli-kit";
import { runSetup } from "../../test/setup";
import { generators } from "./index";
import { planWidget, widgetNames } from "./widget";
import { listIds, objectBody, objectId, objects, withExtensionTarget } from "./xcode";

const fixture = join(import.meta.dirname, "../../test/fixtures/template");
const pbxFixture = join(import.meta.dirname, "../../test/fixtures/xcode/project.pbxproj");
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const pbxPath = "ios/App.xcodeproj/project.pbxproj";
const addWidget = (name: string) => generators[0]!.run(root, name) as { written: string[]; notes: string[] };

function withActivity(options: Record<string, unknown> | undefined) {
  const app = JSON.parse(read("app.json")) as { bundler: { plugins: unknown[] } };
  app.bundler.plugins = app.bundler.plugins.filter(
    (plugin) => !(Array.isArray(plugin) && plugin[0] === "@flyck/activity/plugin"),
  );
  if (options !== undefined) app.bundler.plugins.push(["@flyck/activity/plugin", options]);
  writeFileSync(join(root, "app.json"), JSON.stringify(app, null, 2));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-widget-"));
  cpSync(fixture, root, { recursive: true });
  mkdirSync(join(root, "ios/App.xcodeproj"));
  cpSync(pbxFixture, join(root, pbxPath));
  withActivity({ widgets: { appGroup: "group.com.example.fixture" } });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("widget names", () => {
  test("derive each platform's names from the key", () => {
    expect(widgetNames("order-status")).toEqual({
      key: "order-status",
      type: "OrderStatus",
      kind: "OrderStatusWidget",
      title: "Order Status",
      resource: "order_status",
    });
  });

  test("reject names that aren't lowercase words", () => {
    expect(() => widgetNames("Score")).toThrow(/lowercase/);
    expect(() => widgetNames("score_board")).toThrow(/lowercase/);
    expect(() => widgetNames("-score")).toThrow(/lowercase/);
  });
});

describe("flyck add widget", () => {
  test("fails with what to add when app.json has no widgets.appGroup", () => {
    withActivity({});
    expect(() => addWidget("score")).toThrow(/"widgets": \{ "appGroup": "group\.<your bundle id>" \}/);
    expect(read(pbxPath)).toBe(readFileSync(pbxFixture, "utf8"));
  });

  test("creates the iOS extension target, embedded in the app and depending on it", () => {
    addWidget("score");
    const pbxproj = read(pbxPath);
    const all = objects(pbxproj);
    const target = all.find((entry) => entry.isa === "PBXNativeTarget" && entry.body.includes("name = ScoreWidget;"));
    expect(target?.body).toContain('productType = "com.apple.product-type.app-extension";');
    const app = all.find((entry) => entry.isa === "PBXNativeTarget" && entry.id !== target?.id)!;
    const [dependency] = listIds(app.body, "dependencies");
    expect(objectBody(pbxproj, dependency!)).toContain(`target = ${target!.id}`);
    const embed = listIds(app.body, "buildPhases")
      .map((id) => objectBody(pbxproj, id)!)
      .find((body) => body.includes("dstSubfolderSpec = 13;"));
    expect(embed).toContain("ScoreWidget.appex in Embed Foundation Extensions");
    expect(pbxproj).toContain("PRODUCT_BUNDLE_IDENTIFIER = com.example.fixture.score;");
    expect(pbxproj).toContain("CODE_SIGN_ENTITLEMENTS = ScoreWidget/ScoreWidget.entitlements;");
    expect(pbxproj).toMatch(/isa = PBXFileSystemSynchronizedRootGroup;[\s\S]*?path = ScoreWidget;/);
    // Every id the file references is defined.
    const defined = new Set(
      [...pbxproj.matchAll(/^\t\t([0-9A-F]{24})(?: \/\*.*?\*\/)? = \{/gm)].map((match) => match[1]),
    );
    for (const match of pbxproj.matchAll(/\b([0-9A-F]{24})\b/g)) expect(defined.has(match[1]!)).toBe(true);
  });

  test("signs the app with the entitlements setup writes, once", () => {
    const setup = () => runSetup(root, parseOptions(readPluginEntry(root))).written;
    setup();
    const pbxproj = read(pbxPath);
    expect(pbxproj.match(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/g)).toHaveLength(2);
    addWidget("score");
    expect(read(pbxPath).match(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/g)).toHaveLength(2);
    expect(setup()).toEqual([]);
  });

  test("keeps entitlements the app target already names", () => {
    writeFileSync(
      join(root, pbxPath),
      read(pbxPath).replaceAll(
        "buildSettings = {\n\t\t\t\tASSETCATALOG_COMPILER_APPICON_NAME",
        "buildSettings = {\n\t\t\t\tCODE_SIGN_ENTITLEMENTS = App/Mine.entitlements;\n\t\t\t\tASSETCATALOG_COMPILER_APPICON_NAME",
      ),
    );
    const notes = runSetup(root, parseOptions(readPluginEntry(root))).notes;
    expect(read(pbxPath)).not.toContain("App/App.entitlements");
    expect(notes.join("\n")).toContain("signs with App/Mine.entitlements");
  });

  test("writes the extension's App Group and a starter that reads the key", () => {
    addWidget("score");
    const entitlements = parsePlist(read("ios/ScoreWidget/ScoreWidget.entitlements")) as Record<string, unknown>;
    expect(entitlements["com.apple.security.application-groups"]).toEqual(["group.com.example.fixture"]);
    const info = parsePlist(read("ios/ScoreWidget/Info.plist")) as Record<string, unknown>;
    expect(info.FlyckAppGroup).toBe("group.com.example.fixture");
    expect(info.NSExtension).toEqual({ NSExtensionPointIdentifier: "com.apple.widgetkit-extension" });
    const swift = read("ios/ScoreWidget/ScoreWidget.swift");
    expect(swift).toContain('string(forKey: "score")');
    expect(swift).toContain('StaticConfiguration(kind: "ScoreWidget"');
    expect(swift).toContain(".widgetURL(");
  });

  test("adds a Glance receiver, its provider info and the Compose compiler", () => {
    addWidget("score");
    const kotlin = read("android/app/src/main/java/com/example/fixture/widgets/ScoreWidget.kt");
    expect(kotlin).toContain("class ScoreWidget : GlanceAppWidgetReceiver()");
    expect(kotlin).toContain('getSharedPreferences("flyck.widgets"');
    const manifest = read("android/app/src/main/AndroidManifest.xml");
    expect(manifest).toContain('<receiver android:name="com.example.fixture.widgets.ScoreWidget"');
    expect(manifest.indexOf("<receiver")).toBeLessThan(manifest.indexOf("</application>"));
    expect(read("android/app/src/main/res/xml/score_widget_info.xml")).toContain('android:updatePeriodMillis="0"');
    expect(read("android/build.gradle.kts")).toContain(
      'id("org.jetbrains.kotlin.plugin.compose") version "2.2.0" apply false',
    );
    const gradle = read("android/app/build.gradle.kts");
    expect(gradle).toContain('id("org.jetbrains.kotlin.plugin.compose")');
    expect(gradle).toContain("androidx.glance:glance-appwidget:");
  });

  test("a second run writes nothing and keeps edited starter sources", () => {
    addWidget("score");
    writeFileSync(join(root, "ios/ScoreWidget/ScoreWidget.swift"), "// mine\n");
    const before = read(pbxPath);
    expect(addWidget("score").written).toEqual([]);
    expect(read(pbxPath)).toBe(before);
    expect(read("ios/ScoreWidget/ScoreWidget.swift")).toBe("// mine\n");
    expect(read("android/app/src/main/AndroidManifest.xml").match(/<receiver /g)).toHaveLength(1);
    expect(read("android/app/build.gradle.kts").match(/glance-appwidget/g)).toHaveLength(1);
  });

  test("a second widget gets its own target and shares the embed phase", () => {
    addWidget("score");
    addWidget("order-status");
    const pbxproj = read(pbxPath);
    expect(pbxproj.match(/isa = PBXCopyFilesBuildPhase;/g)).toHaveLength(1);
    expect(pbxproj).toContain("OrderStatusWidget.appex in Embed Foundation Extensions");
    expect(pbxproj).toContain("PRODUCT_BUNDLE_IDENTIFIER = com.example.fixture.order-status;");
    expect(existsSync(join(root, "android/app/src/main/res/xml/order_status_widget_info.xml"))).toBe(true);
  });

  test("setup keeps the extension's App Group in step with app.json", () => {
    addWidget("score");
    const setup = () => runSetup(root, parseOptions(readPluginEntry(root))).written;
    setup();
    withActivity({ widgets: { appGroup: "group.com.example.other" } });
    setup();
    const entitlements = parsePlist(read("ios/ScoreWidget/ScoreWidget.entitlements")) as Record<string, unknown>;
    expect(entitlements["com.apple.security.application-groups"]).toEqual(["group.com.example.other"]);
    expect((parsePlist(read("ios/ScoreWidget/Info.plist")) as Record<string, unknown>).FlyckAppGroup).toBe(
      "group.com.example.other",
    );
    expect(setup()).toEqual([]);
  });

  test("leaves a target of the same name the app made itself", () => {
    const made = withExtensionTarget(readFileSync(pbxFixture, "utf8"), {
      target: "ScoreWidget",
      folder: "ScoreWidget",
      bundleId: "com.example.fixture.score",
      excluded: ["Info.plist"],
      settings: {},
    });
    // The same target under an id this tool would not derive, as if the app created it in Xcode.
    const own = made.replaceAll(objectId("extension", "ScoreWidget", "target"), "AAAAAAAAAAAAAAAAAAAAAAAA");
    writeFileSync(join(root, pbxPath), own);
    addWidget("score");
    expect(read(pbxPath)).toBe(own);
  });

  test("refuses projects older than Xcode 16's synchronized folders", () => {
    const old = readFileSync(pbxFixture, "utf8").replace(/objectVersion = \d+;/, "objectVersion = 56;");
    writeFileSync(join(root, pbxPath), old);
    expect(() => planWidget(root, "score")).toThrow(/objectVersion 56/);
  });
});
