import { utimesSync } from "node:fs";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Fixture } from "../../test/doctorFixture";
import { doctorNativeBuild, expectedNativeModules, lastNativeBuilds, rebuildCommands } from "./doctor-native";
import type { DiscoveredModule } from "./discover";

const fixtures: Fixture[] = [];
afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.remove();
});

const bare = { environment: "bare", cxxNamespace: ["x"], apple: { moduleName: "X" }, android: { cxxLibName: "X" } };

/** An app that depends on flyck, @flyck/ui and @flyck/list, each shipping native code, and Nitro UI's own core. */
function app(dependencies: string[] = ["flyck", "@flyck/ui", "@flyck/list"]) {
  const fixture = new Fixture();
  fixtures.push(fixture);
  fixture.json("package.json", {
    name: "app",
    packageManager: "bun@1.4.4",
    scripts: { ios: "nitro-ui ios", android: "nitro-ui android" },
    dependencies: Object.fromEntries([...dependencies, "nitro-ui-core", "react"].map((name) => [name, "1.0.0"])),
  });
  fixture.json("app.json", { name: "App" });
  for (const name of ["flyck", "@flyck/ui", "@flyck/list", "nitro-ui-core"]) {
    fixture.pkg(name, "1.0.0");
    fixture.json(`node_modules/${name}/nitro.json`, bare);
  }
  fixture.pkg("react", "19.3.0");
  return fixture;
}

/** What `nitro-ui prepare` recorded, at a given time. */
function prepared(fixture: Fixture, names: string[], at = Date.now()) {
  const path = fixture.json(".nitro/android/packages.json", {
    modules: names.map((name) => ({ directory: fixture.path("node_modules", name) })),
  });
  utimesSync(path, at / 1000, at / 1000);
}

function iosBuild(fixture: Fixture, at: number) {
  const binary = fixture.file(".nitro/build/Build/Products/Debug-iphonesimulator/NitroUI.app/NitroUI", "");
  utimesSync(binary, at / 1000, at / 1000);
}

describe("expectedNativeModules", () => {
  it("lists bare native dependencies and configured modules, not Nitro UI's own", () => {
    const fixture = app();
    fixture.json("node_modules/plain/package.json", { name: "plain", version: "1.0.0" });
    fixture.json("Modules/TextMetrics/nitro.json", bare);
    fixture.json("Modules/Empty/package.json", {});
    expect(expectedNativeModules(fixture.root).map((module) => module.label)).toEqual([
      "@flyck/list",
      "@flyck/ui",
      "flyck",
      "Modules/TextMetrics",
    ]);
  });

  it("ignores a dependency whose nitro.json isn't bare, and reads app.json modules", () => {
    const fixture = app(["flyck"]);
    fixture.json("node_modules/flyck/nitro.json", { ...bare, environment: "react-native" });
    fixture.json("node_modules/@flyck/device/audio/nitro.json", bare);
    fixture.json("app.json", { name: "App", modules: ["node_modules/@flyck/device/*"] });
    expect(expectedNativeModules(fixture.root).map((module) => module.label)).toEqual(["@flyck/device/audio"]);
  });
});

describe("doctorNativeBuild", () => {
  it("says the native build is stale when a native package was added without relinking (@flyck/list)", () => {
    const fixture = app();
    prepared(fixture, ["flyck", "@flyck/ui"]);
    const [stale] = doctorNativeBuild(fixture.root);
    expect(stale).toMatchObject({ id: "native.stale", status: "fail" });
    expect(stale!.message).toContain("Native build is stale: @flyck/list ships native code");
    expect(stale!.fix).toBe(
      "bunx flyck prepare, then rebuild: bun run ios -- --device <simulator UDID> (or bun run android -- --device <adb serial>)",
    );
  });

  it("passes once prepare linked every native package", () => {
    const fixture = app();
    prepared(fixture, ["flyck", "@flyck/ui", "@flyck/list"]);
    const checks = doctorNativeBuild(fixture.root);
    expect(checks[0]).toMatchObject({ id: "native.stale", status: "pass" });
    expect(checks[1]).toMatchObject({ id: "native.build-age", status: "skip" });
  });

  it("warns about a module still linked after its package was removed", () => {
    const fixture = app(["flyck", "@flyck/ui"]);
    prepared(fixture, ["flyck", "@flyck/ui", "@flyck/list"]);
    expect(doctorNativeBuild(fixture.root)[0]).toMatchObject({ status: "warn" });
  });

  it("fails a local build older than the last change to the linked modules", () => {
    const fixture = app();
    const now = Date.now();
    prepared(fixture, ["flyck", "@flyck/ui", "@flyck/list"], now);
    iosBuild(fixture, now - 60_000);
    const age = doctorNativeBuild(fixture.root).find((entry) => entry.id === "native.build-age.ios");
    expect(age).toMatchObject({ status: "fail", fix: "bun run ios -- --device <simulator UDID>" });
    expect(age!.message).toContain(".nitro/build/Build/Products/Debug-iphonesimulator/NitroUI.app");
    iosBuild(fixture, now + 60_000);
    expect(doctorNativeBuild(fixture.root).find((entry) => entry.id === "native.build-age.ios")).toMatchObject({
      status: "pass",
    });
  });

  it("reads the APK that the last Android build recorded", () => {
    const fixture = app();
    const now = Date.now();
    prepared(fixture, ["flyck", "@flyck/ui", "@flyck/list"], now);
    const apk = fixture.file("android/app/build/outputs/apk/debug/app-debug.apk", "");
    utimesSync(apk, (now - 60_000) / 1000, (now - 60_000) / 1000);
    fixture.json(".nitro/android/apks/debug.json", { applicationId: "com.example", elements: [{ outputFile: apk }] });
    expect(lastNativeBuilds(fixture.root)).toEqual([{ platform: "android", path: apk, builtAt: now - 60_000 }]);
    expect(doctorNativeBuild(fixture.root).find((entry) => entry.id === "native.build-age.android")?.status).toBe(
      "fail",
    );
  });

  it("warns before the first prepare", () => {
    const fixture = app();
    expect(doctorNativeBuild(fixture.root)).toEqual([
      expect.objectContaining({ status: "warn", fix: "bunx flyck prepare" }),
    ]);
  });

  it("fails when a package's prepare step finds app.json modules out of date", () => {
    const fixture = app();
    prepared(fixture, ["flyck", "@flyck/ui", "@flyck/list"]);
    const device: DiscoveredModule = {
      name: "@flyck/device",
      module: {
        prepare: [
          {
            name: "modules",
            run: (_root, { check }) => ({
              lines: [],
              written: [],
              errors: check ? ["app.json modules lacks node_modules/@flyck/device/audio"] : [],
            }),
          },
        ],
      },
    };
    expect(doctorNativeBuild(fixture.root, [device])[0]).toMatchObject({
      id: "native.prepare",
      status: "fail",
      message:
        "app.json modules are out of date: @flyck/device: app.json modules lacks node_modules/@flyck/device/audio",
    });
  });
});

describe("rebuildCommands", () => {
  it("falls back to nitro-ui when the app has no ios script, and follows the package manager", () => {
    const fixture = new Fixture();
    fixtures.push(fixture);
    fixture.json("package.json", {
      name: "app",
      packageManager: "pnpm@9.0.0",
      scripts: { android: "nitro-ui android" },
    });
    expect(rebuildCommands(fixture.root)).toEqual({
      prepare: "pnpm exec flyck prepare",
      ios: "pnpm exec nitro-ui ios --device <simulator UDID>",
      android: "pnpm android --device <adb serial>",
    });
  });
});
