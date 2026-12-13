import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { readWidgetDeclaration, scanWidgets, syncWidgetTypes, widgetTemplate, widgetsModule } from "../plugin/widgets";
import { planReactWidgets, swiftWidgetBundle, withReactWidgetReceivers } from "./reactWidgets";
import { parseOptions, readPluginEntry } from "flyck/cli-kit";
import { runSetup as coreSetup } from "../../test/setup";

const runSetup = (at: string) => coreSetup(at, parseOptions(readPluginEntry(at)));

const fixture = join(import.meta.dirname, "../../test/fixtures/template");
const pbxFixture = join(import.meta.dirname, "../../test/fixtures/xcode/project.pbxproj");
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};

const TODAY = `import { createWidget, Gauge, Text, VStack } from "@flyck/activity/widget";
export const Widget = createWidget("today")({
  families: ["small", "medium"],
  title: "Today",
  description: "Steps toward today's goal.",
  validateData: (data: { steps: number }) => data,
  component: ({ data }) => <VStack><Text>{data.steps}</Text><Gauge value={data.steps} max={10000} /></VStack>,
});
`;
const NEXT_ORDER = `import { createWidget, Link, Text } from "@flyck/activity/widget";
export const Widget = createWidget("next-order")({
  families: ["small"],
  validateData: (data: { id: string }) => data,
  component: ({ data }) => <Link to="/orders/$id" params={{ id: data.id }}><Text>Next</Text></Link>,
});
`;

function app(activity: Record<string, unknown> = { widgets: { appGroup: "group.com.example.fixture" } }) {
  const config = JSON.parse(read("app.json")) as { bundler: { plugins: unknown[] } };
  config.bundler.plugins = [
    ["flyck/plugin", { routesDirectory: "app", routeFileIgnorePattern: "(^|/)(modules|__tests__)(/|$)" }],
    ["@flyck/activity/plugin", activity],
  ];
  writeFileSync(join(root, "app.json"), JSON.stringify(config, null, 2));
}

const conventions = { routesDirectory: "app", routeFileIgnorePattern: "(^|/)(modules|__tests__)(/|$)" };

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-react-widgets-"));
  cpSync(fixture, root, { recursive: true });
  mkdirSync(join(root, "ios/App.xcodeproj"));
  cpSync(pbxFixture, join(root, "ios/App.xcodeproj/project.pbxproj"));
  write("src/app/index.tsx", "");
  write("src/app/today.widget.tsx", TODAY);
  write("src/app/orders/next-order.widget.tsx", NEXT_ORDER);
  write("src/app/orders/modules/draft.widget.tsx", "");
  app();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("widget discovery", () => {
  test("finds *.widget.tsx under the routes folder, skipping ignored folders", () => {
    expect(scanWidgets(root, conventions).map((file) => file.id)).toEqual(["next-order", "today"]);
  });

  test("reads the literal declaration setup registers", () => {
    const [nextOrder, today] = scanWidgets(root, conventions).map((file) => readWidgetDeclaration(root, file));
    expect(today).toMatchObject({
      id: "today",
      families: ["small", "medium"],
      title: "Today",
      description: "Steps toward today's goal.",
    });
    expect(nextOrder).toMatchObject({ id: "next-order", families: ["small"], title: "Next Order" });
  });

  test("an id that doesn't match the file name fails, naming both", () => {
    write("src/app/today.widget.tsx", TODAY.replace('createWidget("today")', 'createWidget("tomorrow")'));
    const [, today] = scanWidgets(root, conventions);
    expect(() => readWidgetDeclaration(root, today!)).toThrow(
      'src/app/today.widget.tsx: createWidget("tomorrow") should be createWidget("today")',
    );
  });

  test("families must be a literal list of known families", () => {
    write("src/app/today.widget.tsx", TODAY.replace('["small", "medium"]', '["small", "huge"]'));
    const [, today] = scanWidgets(root, conventions);
    expect(() => readWidgetDeclaration(root, today!)).toThrow('not "huge"');
  });

  test("writes widgets.gen.ts registering each widget's type on Register", () => {
    syncWidgetTypes(root, conventions);
    const types = read("src/widgets.gen.ts");
    expect(types).toContain('import type { Widget as Widget0 } from "./app/orders/next-order.widget";');
    expect(types).toContain('import type { Widget as Widget1 } from "./app/today.widget";');
    expect(types).toContain('      "next-order": typeof Widget0;');
    expect(types).toContain('declare module "flyck" {');
  });

  test("the registry module imports each widget and registers it by id", () => {
    const code = widgetsModule(scanWidgets(root, conventions));
    expect(code).toContain(`import { registerWidgets } from "@flyck/activity";`);
    expect(code).toContain(`registerWidgets({ "next-order": widget0, "today": widget1 });`);
  });

  test("the template declares a widget with the file's id", () => {
    expect(widgetTemplate("weather")).toContain(`export const Widget = createWidget("weather")({`);
  });
});

describe("flyck setup: react widgets", () => {
  test("adds one extension with the renderer and a widget kind per file", () => {
    runSetup(root);
    const pbxproj = read("ios/App.xcodeproj/project.pbxproj");
    expect(pbxproj).toContain("name = FlyckWidgets;");
    expect(pbxproj).toContain("PRODUCT_BUNDLE_IDENTIFIER = com.example.fixture.widgets;");
    expect(read("ios/FlyckWidgets/FlyckWidgetRenderer.swift")).toContain("struct FlyckWidgetView: View");
    expect(read("ios/FlyckWidgets/FlyckLayoutRenderer.swift")).toContain("struct FlyckNodeView: View");
    const bundle = read("ios/FlyckWidgets/FlyckWidgets.swift");
    expect(bundle).toContain('StaticConfiguration(kind: "TodayWidget", provider: FlyckWidgetProvider(id: "today"))');
    expect(bundle).toContain(".supportedFamilies([.systemSmall, .systemMedium])");
    expect(bundle).toContain("    NextOrderWidget()\n    TodayWidget()");
    expect(read("ios/FlyckWidgets/Info.plist")).toContain("group.com.example.fixture");
  });

  test("adds the Glance renderer, a receiver per widget, provider info and strings", () => {
    runSetup(root);
    const kotlin = read("android/app/src/main/java/com/example/fixture/widgets/FlyckWidgets.kt");
    expect(kotlin).toContain("package com.example.fixture.widgets");
    expect(kotlin).toContain('class TodayWidget : FlyckWidgetReceiver("today", listOf("small", "medium"), "Today")');
    const manifest = read("android/app/src/main/AndroidManifest.xml");
    expect(manifest).toContain('<receiver android:name="com.example.fixture.widgets.NextOrderWidget"');
    expect(read("android/app/src/main/res/xml/flyck_today_widget_info.xml")).toContain('android:targetCellWidth="2"');
    expect(read("android/app/src/main/res/values/flyck_widgets.xml")).toContain("Steps toward today\\'s goal.");
    expect(read("android/app/build.gradle.kts")).toContain("androidx.glance:glance-appwidget");
  });

  test("running it again changes nothing, and a removed widget's receiver goes", () => {
    runSetup(root);
    const manifest = read("android/app/src/main/AndroidManifest.xml");
    runSetup(root);
    expect(read("android/app/src/main/AndroidManifest.xml")).toBe(manifest);
    rmSync(join(root, "src/app/orders/next-order.widget.tsx"));
    runSetup(root);
    expect(read("android/app/src/main/AndroidManifest.xml")).not.toContain("NextOrderWidget");
    expect(read("ios/FlyckWidgets/FlyckWidgets.swift")).not.toContain("NextOrderWidget");
  });

  test("an app with widgets and no App Group fails with the entry to add", () => {
    app({});
    expect(() => planReactWidgets(root)).toThrow(/widgets \(next-order, today\)[\s\S]*"appGroup"/);
  });

  test("an app without widgets writes nothing", () => {
    rmSync(join(root, "src/app/today.widget.tsx"));
    rmSync(join(root, "src/app/orders/next-order.widget.tsx"));
    expect(planReactWidgets(root).outputs).toEqual([]);
    runSetup(root);
    expect(existsSync(join(root, "ios/FlyckWidgets"))).toBe(false);
  });
});

describe("generated sources", () => {
  const declaration = (id: string) => ({
    id,
    file: `/x/${id}.widget.tsx`,
    families: ["small" as const],
    title: id,
    description: undefined,
  });

  test("more than ten widgets nest bundles", () => {
    const bundle = swiftWidgetBundle(Array.from({ length: 12 }, (_, index) => declaration(`w${index}`)));
    expect(bundle).toContain("FlyckWidgets1().body");
    expect(bundle).toContain("FlyckWidgets2().body");
  });

  test("the manifest block is replaced in place", () => {
    const manifest = "<manifest>\n  <application>\n  </application>\n</manifest>\n";
    const once = withReactWidgetReceivers(manifest, [declaration("a")], "com.x.widgets");
    expect(withReactWidgetReceivers(once, [declaration("a")], "com.x.widgets")).toBe(once);
    expect(withReactWidgetReceivers(once, [], "com.x.widgets")).toBe(manifest);
  });
});
