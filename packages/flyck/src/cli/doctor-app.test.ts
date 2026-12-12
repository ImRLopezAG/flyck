import { afterEach, describe, expect, it } from "vite-plus/test";
import { Fixture } from "../../test/doctorFixture";
import { doctorEntry, doctorPlugins, doctorUsageStrings, manifestPermissions, pluginPackage } from "./doctor-app";
import type { DiscoveredModule } from "./discover";

const fixtures: Fixture[] = [];
afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.remove();
});

function app(plugins: unknown[], dependencies: Record<string, string> = { flyck: "1.0.0" }) {
  const fixture = new Fixture();
  fixtures.push(fixture);
  fixture.json("package.json", { name: "app", packageManager: "bun@1.4.4", dependencies });
  fixture.json("app.json", { name: "App", bundler: { plugins } });
  for (const name of Object.keys(dependencies)) fixture.pkg(name, "1.0.0");
  return fixture;
}

const plist = (entries: Record<string, string>) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n${Object.entries(entries)
    .map(([key, value]) => `  <key>${key}</key>\n  <string>${value}</string>\n`)
    .join("")}</dict>\n</plist>\n`;
const manifest = (permissions: string[]) =>
  `<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">\n${permissions
    .map((permission) => `  <uses-permission android:name="${permission}" />\n`)
    .join("")}</manifest>\n`;

function native(fixture: Fixture, info: Record<string, string>, permissions: string[]) {
  fixture.file("ios/App/Info.plist", plist(info));
  fixture.file("ios/App/AppDelegate.swift", "");
  fixture.file("android/app/src/main/AndroidManifest.xml", manifest(permissions));
}

describe("doctorPlugins", () => {
  it("fails a plugin whose package isn't installed, with the flyck add command", () => {
    const checks = doctorPlugins(app(["flyck/plugin", "@flyck/device/plugin", ["other-plugin", {}]]).root, []);
    expect(checks.filter((entry) => entry.status === "fail")).toEqual([
      expect.objectContaining({
        message: 'app.json plugin "@flyck/device/plugin" comes from @flyck/device, which isn\'t installed.',
        fix: "bunx flyck add device (or remove the entry from app.json)",
      }),
      expect.objectContaining({ fix: "bun add other-plugin (or remove the entry from app.json)" }),
    ]);
  });

  it("warns about a plugin package installed only through another package", () => {
    const fixture = app(["flyck/plugin", "@flyck/style/plugin/tailwind"]);
    fixture.pkg("@flyck/style", "1.0.0");
    expect(doctorPlugins(fixture.root, [])).toContainEqual(
      expect.objectContaining({ status: "warn", fix: "bun add @flyck/style@1.0.0" }),
    );
  });

  it("passes plugins from declared packages, and skips relative ones", () => {
    const checks = doctorPlugins(app(["flyck/plugin", "./local-plugin.ts"]).root, []);
    expect(checks.map((entry) => entry.status)).toEqual(["pass", "pass"]);
  });

  it("fails an installed package whose required plugin isn't registered, but not an opt-in one", () => {
    const fixture = app(["flyck/plugin"]);
    const modules: DiscoveredModule[] = [
      { name: "@flyck/db", module: { defaultPlugin: "@flyck/db/plugin" } },
      { name: "@flyck/i18n", module: { defaultPlugin: ["@flyck/i18n/plugin", { locales: ["en"] }] } },
      { name: "@flyck/telemetry", module: { defaultPlugin: "@flyck/telemetry/plugin" } },
      { name: "@flyck/forms", module: {} },
    ];
    const missing = doctorPlugins(fixture.root, modules).filter((entry) => entry.id === "app.plugin-registered");
    expect(missing).toEqual([
      expect.objectContaining({ status: "fail", fix: "bunx flyck add db" }),
      expect.objectContaining({ status: "fail", fix: "bunx flyck add i18n" }),
    ]);
  });

  it("takes the package from a plugin specifier", () => {
    expect(pluginPackage("@flyck/style/plugin/tailwind")).toBe("@flyck/style");
    expect(pluginPackage("flyck/plugin")).toBe("flyck");
    expect(pluginPackage("./plugin.ts")).toBeUndefined();
  });
});

describe("doctorUsageStrings", () => {
  it("fails a manifest permission whose iOS usage string is missing", () => {
    const fixture = app(["flyck/plugin"]);
    native(fixture, {}, ["android.permission.INTERNET", "android.permission.CAMERA"]);
    const [entry] = doctorUsageStrings(fixture.root);
    expect(entry).toMatchObject({ status: "fail" });
    expect(entry!.message).toBe(
      "AndroidManifest.xml requests CAMERA, but Info.plist has no NSCameraUsageDescription, so iOS ends the app when it asks for the camera.",
    );
    expect(entry!.fix).toBe(
      'bunx flyck add permissions, then add "camera": "<why the app needs it>" to the "@flyck/permissions/plugin" entry in app.json, then run bunx flyck setup',
    );
  });

  it("passes when the usage string is there", () => {
    const fixture = app(["flyck/plugin"]);
    native(fixture, { NSCameraUsageDescription: "Scans receipts." }, ["android.permission.CAMERA"]);
    expect(doctorUsageStrings(fixture.root)).toEqual([expect.objectContaining({ status: "pass" })]);
  });

  it("leaves options @flyck/permissions declares to that package's own check", () => {
    const fixture = app(["flyck/plugin", ["@flyck/permissions/plugin", { camera: "Scans receipts." }]]);
    native(fixture, {}, ["android.permission.CAMERA"]);
    const [entry] = doctorUsageStrings(fixture.root);
    expect(entry).toMatchObject({ status: "pass" });
    expect(entry!.message).toContain("camera is declared in @flyck/permissions");
  });

  it("asks for the microphone on both platforms when the device audio module is linked", () => {
    const fixture = app(["flyck/plugin", "@flyck/permissions/plugin"]);
    fixture.json("app.json", {
      name: "App",
      modules: ["node_modules/@flyck/device/audio"],
      bundler: { plugins: ["flyck/plugin", "@flyck/permissions/plugin"] },
    });
    fixture.json("node_modules/@flyck/device/audio/nitro.json", { environment: "bare" });
    native(fixture, {}, []);
    const checks = doctorUsageStrings(fixture.root);
    expect(checks.map((entry) => entry.message)).toEqual([
      "@flyck/device/audio is linked, but Info.plist has no NSMicrophoneUsageDescription, so iOS ends the app when it asks for the microphone.",
      "@flyck/device/audio is linked, but AndroidManifest.xml doesn't request RECORD_AUDIO, so Android refuses the microphone.",
    ]);
    expect(checks[0]!.fix).toContain(
      'Add "microphone": "<why the app needs it>" to the "@flyck/permissions/plugin" entry',
    );
  });

  it("ignores manifest permissions the manifest removes", () => {
    expect([
      ...manifestPermissions(
        '<uses-permission android:name="android.permission.CAMERA" tools:node="remove" />\n<uses-permission android:name="android.permission.RECORD_AUDIO"/>',
      ),
    ]).toEqual(["android.permission.RECORD_AUDIO"]);
  });
});

describe("doctorEntry", () => {
  it("passes an app with only src/router.ts", () => {
    const fixture = app(["flyck/plugin"]);
    fixture.file("src/router.ts", "export function getRouter() {}\n");
    expect(doctorEntry(fixture.root)).toEqual([
      expect.objectContaining({ status: "pass", message: "flyck serves the app's entry from src/router.ts." }),
    ]);
  });

  it("notes a one-line index.tsx that can be deleted", () => {
    const fixture = app(["flyck/plugin"]);
    fixture.file("src/router.tsx", "export function getRouter() {}\n");
    fixture.file("src/index.tsx", 'import "flyck/entry";\n');
    const [entry] = doctorEntry(fixture.root);
    expect(entry).toMatchObject({
      status: "warn",
      message: "src/index.tsx only imports flyck/entry, which flyck now provides from src/router.tsx.",
      fix: "Delete src/index.tsx",
    });
  });

  it("passes a custom entry with its own code", () => {
    const fixture = app(["flyck/plugin"]);
    fixture.json("app.json", { name: "App", entry: "src/main.ts", bundler: { plugins: ["flyck/plugin"] } });
    fixture.file("src/router.ts", "export function getRouter() {}\n");
    fixture.file("src/main.ts", 'import "./polyfills";\nimport "flyck/entry";\n');
    expect(doctorEntry(fixture.root)[0]).toMatchObject({
      status: "pass",
      message: "The app bundles from its own entry, src/main.ts.",
    });
  });

  it("fails when the router file is missing", () => {
    const fixture = app([["flyck/plugin", { routerEntry: "setup/router.ts" }]]);
    expect(doctorEntry(fixture.root)[0]).toMatchObject({ status: "fail" });
    expect(doctorEntry(fixture.root)[0]!.message).toContain("src/setup/router.ts is missing");
  });
});
