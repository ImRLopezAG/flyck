import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseOptions } from "../plugin/options";
import { doctorLinking, planLinking } from "./linking";
import { parsePlist } from "./plist";
import { applySplash, readPluginEntry } from "./splash";

// The template app's native files, as `nitro-ui init` writes them.
const fixture = join(import.meta.dirname, "__fixtures__/template");
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const linking = () => parseOptions(readPluginEntry(root)).linking ?? {};
const setup = () => applySplash(planLinking(root, linking()).outputs);
const ACTIVITY = "android/app/src/main/java/com/example/fixture/MainActivity.kt";
const MANIFEST = "android/app/src/main/AndroidManifest.xml";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-linking-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("nitro-router setup: linking", () => {
  test("switches both base classes and adds the scheme, the domain and the intent filters", () => {
    const original = { plist: read("ios/App/Info.plist") };
    setup();
    expect(read("ios/App/SceneDelegate.swift")).toBe(
      "import NitroUIRuntime\nimport NitroRouter\n\nfinal class SceneDelegate: NitroRouterSceneDelegate {}\n",
    );
    expect(read(ACTIVITY)).toBe(
      "package com.example.fixture\n\nimport com.margelo.nitro.nitrorouter.NitroRouterActivity\n\nclass MainActivity : NitroRouterActivity()\n",
    );
    const plist = parsePlist(read("ios/App/Info.plist")) as Record<string, unknown>;
    expect(plist.CFBundleURLTypes).toEqual([{ CFBundleURLName: "nitro-router", CFBundleURLSchemes: ["myapp"] }]);
    // It records the domains it wrote, and every other entry is untouched.
    expect(plist.NitroRouterAssociatedDomains).toEqual(["example.com"]);
    expect(
      read("ios/App/Info.plist").replace(
        /\t<key>(CFBundleURLTypes|NitroRouterAssociatedDomains)<\/key>\n\t<array>[\s\S]*?\n\t<\/array>\n/g,
        "",
      ),
    ).toBe(original.plist);
    const entitlements = parsePlist(read("ios/App/App.entitlements")) as Record<string, unknown>;
    expect(entitlements["com.apple.developer.associated-domains"]).toEqual(["applinks:example.com"]);
    const manifest = read(MANIFEST);
    expect(manifest).toContain('<data android:scheme="myapp" />');
    expect(manifest).toContain('<intent-filter android:autoVerify="true">');
    expect(manifest).toContain('<data android:host="example.com" />');
    // The launcher filter stays, and the new ones sit inside MainActivity.
    expect(manifest).toContain('<category android:name="android.intent.category.LAUNCHER" />');
    expect(manifest.indexOf("android.intent.action.VIEW")).toBeLessThan(manifest.indexOf("</activity>"));
  });

  test("a second run changes nothing", () => {
    setup();
    expect(setup()).toEqual([]);
  });

  test("keeps the app's own URL types and associated domains, and updates its own when the options change", () => {
    setup();
    const plistPath = join(root, "ios/App/Info.plist");
    writeFileSync(
      plistPath,
      read("ios/App/Info.plist").replace(
        "<key>CFBundleURLTypes</key>\n\t<array>\n",
        "<key>CFBundleURLTypes</key>\n\t<array>\n\t\t<dict>\n\t\t\t<key>CFBundleURLName</key>\n\t\t\t<string>oauth</string>\n\t\t\t<key>CFBundleURLSchemes</key>\n\t\t\t<array>\n\t\t\t\t<string>com.googleusercontent.apps.x</string>\n\t\t\t</array>\n\t\t</dict>\n",
      ),
    );
    const entitlementsPath = join(root, "ios/App/App.entitlements");
    writeFileSync(
      entitlementsPath,
      read("ios/App/App.entitlements").replace(
        "<string>applinks:example.com</string>",
        "<string>webcredentials:example.com</string>\n\t\t<string>applinks:example.com</string>",
      ),
    );
    writeFileSync(
      join(root, "app.json"),
      read("app.json").replace('"myapp"', '"notes"').replace("example.com", "notes.example.com"),
    );
    setup();
    const plist = parsePlist(read("ios/App/Info.plist")) as Record<string, unknown>;
    expect(plist.CFBundleURLTypes).toEqual([
      { CFBundleURLName: "oauth", CFBundleURLSchemes: ["com.googleusercontent.apps.x"] },
      { CFBundleURLName: "nitro-router", CFBundleURLSchemes: ["notes"] },
    ]);
    const entitlements = parsePlist(read("ios/App/App.entitlements")) as Record<string, unknown>;
    expect(entitlements["com.apple.developer.associated-domains"]).toEqual([
      "webcredentials:example.com",
      "applinks:notes.example.com",
    ]);
    const manifest = read(MANIFEST);
    expect(manifest).not.toContain('android:scheme="myapp"');
    expect(manifest.match(/nitro-router linking: generated/g)).toHaveLength(1);
  });

  test("keeps an applinks domain added by hand while replacing its own", () => {
    setup();
    const entitlementsPath = join(root, "ios/App/App.entitlements");
    writeFileSync(
      entitlementsPath,
      read("ios/App/App.entitlements").replace(
        "<string>applinks:example.com</string>",
        "<string>applinks:example.org</string>\n\t\t<string>applinks:example.com</string>",
      ),
    );
    writeFileSync(join(root, "app.json"), read("app.json").replace("example.com", "notes.example.com"));
    setup();
    const entitlements = parsePlist(read("ios/App/App.entitlements")) as Record<string, unknown>;
    expect(entitlements["com.apple.developer.associated-domains"]).toEqual([
      "applinks:example.org",
      "applinks:notes.example.com",
    ]);
    expect(doctorLinking(root, linking())).toEqual([]);
  });

  test("keeps an applinks domain that was there before the first run", () => {
    writeFileSync(
      join(root, "ios/App/App.entitlements"),
      '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n\t<key>com.apple.developer.associated-domains</key>\n\t<array>\n\t\t<string>applinks:example.org</string>\n\t</array>\n</dict>\n</plist>\n',
    );
    setup();
    const entitlements = parsePlist(read("ios/App/App.entitlements")) as Record<string, unknown>;
    expect(entitlements["com.apple.developer.associated-domains"]).toEqual([
      "applinks:example.org",
      "applinks:example.com",
    ]);
  });

  test("gives a self-closing MainActivity a body for its intent filters", () => {
    writeFileSync(
      join(root, MANIFEST),
      read(MANIFEST).replace(/<activity ([^>]*)>[\s\S]*<\/activity>/, "<activity $1 />"),
    );
    setup();
    const manifest = read(MANIFEST);
    expect(manifest).toMatch(/<activity [^>]*android:name="\.MainActivity"[^>]*[^/]>\n/);
    expect(manifest).toContain('<data android:scheme="myapp" />');
    expect(manifest.indexOf('<data android:scheme="myapp" />')).toBeLessThan(manifest.indexOf("</activity>"));
    expect(setup()).toEqual([]);
  });

  test("leaves a MainActivity with a custom base class alone and says what to do", () => {
    writeFileSync(join(root, ACTIVITY), "package com.example.fixture\n\nclass MainActivity : BaseActivity()\n");
    const { outputs, notes } = planLinking(root, linking());
    expect(outputs.map((output) => output.path)).not.toContain(join(root, ACTIVITY));
    expect(notes).toContain("MainActivity.kt: make MainActivity extend NitroRouterActivity.");
  });

  test("an empty linking option removes what an earlier run wrote and nothing else", () => {
    const original = { plist: read("ios/App/Info.plist"), manifest: read(MANIFEST) };
    setup();
    writeFileSync(join(root, "app.json"), '{ "bundler": { "plugins": [["nitro-router/plugin", {}]] } }\n');
    setup();
    expect(read("ios/App/Info.plist")).toBe(original.plist);
    expect(read(MANIFEST)).toBe(original.manifest);
    const entitlements = parsePlist(read("ios/App/App.entitlements")) as Record<string, unknown>;
    expect(entitlements["com.apple.developer.associated-domains"]).toBeUndefined();
  });
});

describe("nitro-router doctor: linking", () => {
  test("reports a scheme in the options that is missing from Info.plist, and nothing after setup", () => {
    const before = doctorLinking(root, linking());
    expect(before).toContain('ios: URL scheme "myapp" is missing from Info.plist.');
    expect(before).toContain("ios: SceneDelegate does not subclass NitroRouterSceneDelegate.");
    expect(before).toContain("android: MainActivity does not extend NitroRouterActivity.");
    setup();
    expect(doctorLinking(root, linking())).toEqual([]);
  });

  test("reports a hand edit that drops the intent filter", () => {
    setup();
    writeFileSync(join(root, MANIFEST), read(MANIFEST).replace('<data android:scheme="myapp" />', ""));
    expect(doctorLinking(root, linking())).toEqual([
      "android: MainActivity's intent filters do not match app.json's linking.",
    ]);
  });
});
