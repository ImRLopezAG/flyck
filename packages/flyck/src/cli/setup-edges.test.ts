import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { withoutManifestBlock } from "../cli-kit/manifest";
import { parsePlist, writePlist, type PlistValue } from "../cli-kit/plist";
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

describe("withoutManifestBlock", () => {
  const markers = { start: "<!-- flyck:start -->", end: "<!-- flyck:end -->" };

  it("keeps app-owned XML that shares a line with the opening marker", () => {
    const manifest = `<manifest xmlns:android="http://schemas.android.com/apk/res/android"><!-- flyck:start -->\n  <uses-permission android:name="android.permission.INTERNET" />\n<!-- flyck:end -->\n  <application />\n</manifest>\n`;
    expect(withoutManifestBlock(manifest, markers)[0]).toBe(
      `<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n  <application />\n</manifest>\n`,
    );
  });

  it("removes a block on its own lines together with its line, for LF and CRLF", () => {
    for (const eol of ["\n", "\r\n"]) {
      const manifest = [
        "<manifest>",
        "  <!-- flyck:start -->",
        '  <uses-permission android:name="android.permission.INTERNET" />',
        "  <!-- flyck:end -->",
        "  <application />",
        "</manifest>",
        "",
      ].join(eol);
      expect(withoutManifestBlock(manifest, markers)).toEqual([
        ["<manifest>", "  <application />", "</manifest>", ""].join(eol),
        `<manifest>${eol}`.length,
      ]);
    }
  });
});

describe("plist round trip", () => {
  it("decodes numeric character references instead of escaping them again", () => {
    const xml = `<plist version="1.0"><dict><key>Usage</key><string>Don&#8217;t &#x2014; ok</string></dict></plist>`;
    const value = parsePlist(xml) as Record<string, string>;
    expect(value.Usage).toBe("Don\u2019t \u2014 ok");
    expect(writePlist(value as never)).not.toContain("&amp;#");
  });

  it("keeps a dictionary key named __proto__ as an ordinary key", () => {
    const xml = writePlist(
      Object.fromEntries([
        ["__proto__", "kept"],
        ["Nested", Object.fromEntries([["__proto__", { Inner: "value" }]])],
      ]) as PlistValue,
    );
    const value = parsePlist(xml) as Record<string, PlistValue>;
    expect(Object.hasOwn(value, "__proto__")).toBe(true);
    expect(value["__proto__"]).toBe("kept");
    const nested = value.Nested as Record<string, PlistValue>;
    expect(Object.hasOwn(nested, "__proto__")).toBe(true);
    expect(nested["__proto__"]).toEqual({ Inner: "value" });
    expect(writePlist(value)).toBe(xml);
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

describe("tsconfig paths", () => {
  it("prefers an exact alias over a wildcard, and keeps $ in the import as written", async () => {
    const { expandAlias } = await import("../plugin/tsconfigPaths");
    const patterns = [
      { prefix: "@/config", suffix: "", wildcard: false, targets: ["/app/config.ts"] },
      { prefix: "@/components/", suffix: "", wildcard: true, targets: ["/app/ui/*"] },
      { prefix: "@/", suffix: "", wildcard: true, targets: ["/app/src/*"] },
    ];
    expect(expandAlias(patterns, "@/config")).toEqual(["/app/config.ts"]);
    expect(expandAlias(patterns, "@/components/$&x")).toEqual(["/app/ui/$&x"]);
    const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { readTsconfigPaths } = await import("../plugin/tsconfigPaths");
    const root = mkdtempSync(join(tmpdir(), "flyck-paths-"));
    writeFileSync(
      join(root, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { paths: { "@/*": ["src/*"], "@/components/*": ["ui/*"], "@/config": ["config.ts"] } },
      }),
    );
    expect(readTsconfigPaths(root).map((pattern) => pattern.prefix)).toEqual(["@/config", "@/components/", "@/"]);
    rmSync(root, { recursive: true, force: true });
  });
});

describe("iosAppFolder", () => {
  it("picks the app's folder over a widget extension that sorts first", async () => {
    const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { iosAppFolder } = await import("../cli-kit/paths");
    const root = mkdtempSync(join(tmpdir(), "flyck-ios-"));
    for (const [folder, plist] of [
      ["ActivityWidgets", "<plist><dict><key>NSExtension</key><dict/></dict></plist>"],
      ["NitroUI", "<plist><dict/></plist>"],
    ]) {
      mkdirSync(join(root, "ios", folder!), { recursive: true });
      writeFileSync(join(root, "ios", folder!, "Info.plist"), plist!);
    }
    expect(iosAppFolder(root)).toBe(join(root, "ios", "NitroUI"));
    writeFileSync(join(root, "ios", "NitroUI", "AppDelegate.swift"), "");
    expect(iosAppFolder(root)).toBe(join(root, "ios", "NitroUI"));
    rmSync(root, { recursive: true, force: true });
  });
});

describe("route option readers", () => {
  it("read navigator and accessory from the route's options only", async () => {
    const { readAccessory, readNavigator } = await import("../plugin/navigatorMap");
    const code = `const { navigator } = globalThis;
export const Route = createFileRoute("/_tabs")({ navigator: "tabs", accessory: "player" });`;
    expect(readNavigator("a.tsx", code)).toBe("tabs");
    expect(readAccessory("a.tsx", code)).toBe("player");
    expect(readNavigator("a.tsx", `export const Route = createRootRoute({ navigator: "stack" });`)).toBe("stack");
    expect(
      readNavigator("a.tsx", `export const Route = createRootRouteWithContext<{ a: 1 }>()({ navigator: "split" });`),
    ).toBe("split");
    expect(readNavigator("a.tsx", `const options = { navigator: someValue };`)).toBeUndefined();
  });
});
