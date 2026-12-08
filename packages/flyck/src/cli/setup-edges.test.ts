import { describe, expect, it } from "vite-plus/test";
import { parsePlist, writePlist } from "../cli-kit/plist";
import { isScannedRouteFile } from "../plugin/scan";
import { withPermissionBlock } from "./network";
import { withSplashTheme } from "./splash";

describe("withSplashTheme", () => {
  it("replaces a theme that follows android:name instead of adding a second one", () => {
    const manifest = `<activity android:name=".MainActivity" android:exported="true" android:theme="@style/AppTheme">`;
    const result = withSplashTheme(manifest);
    expect(result.match(/android:theme=/g)).toHaveLength(1);
    expect(result).toContain('android:theme="@style/Theme.Flyck.Splash"');
    expect(result).toContain('android:name=".MainActivity"');
  });

  it("replaces a theme that comes before android:name", () => {
    const result = withSplashTheme(`<activity android:theme="@style/AppTheme" android:name=".MainActivity">`);
    expect(result.match(/android:theme=/g)).toHaveLength(1);
  });
});

describe("withPermissionBlock", () => {
  it("handles a manifest with CRLF line endings", () => {
    const manifest = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">\r\n  <application />\r\n</manifest>\r\n`;
    expect(withPermissionBlock(manifest, "network", ["android.permission.INTERNET"])).toContain(
      '<uses-permission android:name="android.permission.INTERNET" />',
    );
  });
});

describe("plist round trip", () => {
  it("decodes numeric character references instead of escaping them again", () => {
    const xml = `<plist version="1.0"><dict><key>Usage</key><string>Don&#8217;t &#x2014; ok</string></dict></plist>`;
    const value = parsePlist(xml) as Record<string, string>;
    expect(value.Usage).toBe("Don\u2019t \u2014 ok");
    expect(writePlist(value as never)).not.toContain("&amp;#");
  });
});

describe("isScannedRouteFile", () => {
  it("admits route scripts and skips helpers, stylesheets, dotfiles and, for scaffolding, slot files", () => {
    expect(isScannedRouteFile("notes/$id.tsx", "-")).toBe(true);
    expect(isScannedRouteFile("-components/Button.tsx", "-")).toBe(false);
    expect(isScannedRouteFile("notes.css", "-")).toBe(false);
    expect(isScannedRouteFile(".notes.tsx.swp", "-")).toBe(false);
    expect(isScannedRouteFile("@modal/default.tsx", "-")).toBe(true);
    expect(isScannedRouteFile("@modal/default.tsx", "-", false)).toBe(false);
  });
});

describe("single-platform apps", () => {
  it("plan linking, network and splash without the missing platform's project", async () => {
    const { cpSync, mkdtempSync, rmSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { planLinking, doctorLinking } = await import("./linking");
    const { planNetwork } = await import("./network");
    const { planSplash } = await import("./splash");
    for (const missing of ["ios", "android"]) {
      const root = mkdtempSync(join(tmpdir(), "flyck-single-"));
      cpSync(join(import.meta.dirname, "__fixtures__/app"), root, { recursive: true });
      rmSync(join(root, missing), { recursive: true, force: true });
      const linking = { schemes: ["demo"], domains: [] };
      const paths = [
        ...planLinking(root, linking).outputs,
        ...planNetwork(root).outputs,
        ...planSplash(root, { backgroundColor: "#ffffff" }),
      ].map((output) => output.path);
      expect(paths.some((path) => path.includes(`${root}/${missing}/`))).toBe(false);
      expect(() => doctorLinking(root, linking)).not.toThrow();
      rmSync(root, { recursive: true, force: true });
    }
  });
});
