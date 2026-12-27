import { rmSync } from "node:fs";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Fixture, fakeExec } from "../../test/doctorFixture";
import type { Check } from "./doctor-report";
import {
  androidRequirements,
  doctorToolchain,
  javaMajor,
  maxJavaForGradle,
  minJavaForAgp,
  requiredSwiftTools,
  type ToolchainContext,
} from "./doctor-toolchain";
import { compareVersions, satisfies } from "./semver";

const fixtures: Fixture[] = [];
afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.remove();
});

/** An app as the Nitro UI template lays it out, with a prepared .nitro folder and an SDK beside it. */
function app() {
  const fixture = new Fixture();
  fixtures.push(fixture);
  fixture.json("package.json", { name: "app", packageManager: "bun@1.4.4", scripts: { ios: "nitro-ui ios" } });
  fixture.json("app.json", { name: "App" });
  fixture.file(".nitro/app/Package.swift", "// swift-tools-version: 6.4\nimport PackageDescription\n");
  fixture.file(".nitro/native/app-flyck/Package.swift", "// swift-tools-version:5.9\n");
  fixture.file(
    "android/build.gradle.kts",
    'plugins {\n  id("com.android.application") version "8.13.2" apply false\n}\n',
  );
  fixture.file("android/app/build.gradle.kts", 'android {\n  compileSdk = 36\n  ndkVersion = "29.0.14206865"\n}\n');
  fixture.file(
    "android/gradle/wrapper/gradle-wrapper.properties",
    "distributionUrl=https\\://services.gradle.org/distributions/gradle-8.13-bin.zip\n",
  );
  fixture.file(
    "runtime/android/build.gradle.kts",
    'android {\n  compileSdk = 36\n  ndkVersion = "29.0.14206865"\n  externalNativeBuild {\n    cmake {\n      path = file("CMakeLists.txt")\n      version = "3.22.1"\n    }\n  }\n  compileOptions {\n    sourceCompatibility = JavaVersion.VERSION_17\n  }\n}\n',
  );
  fixture.file(".nitro/android/paths.properties", `runtimeDirectory=${fixture.path("runtime/android")}\n`);
  for (const folder of [
    "sdk/platforms/android-36",
    "sdk/ndk/29.0.14206865",
    "sdk/cmake/3.22.1",
    "sdk/build-tools/36.0.0",
  ])
    fixture.folder(folder);
  fixture.file("sdk/platform-tools/adb", "");
  fixture.file("bin/adb", "");
  return fixture;
}

const xcode = {
  "xcode-select -p": { stdout: "/Applications/Xcode.app/Contents/Developer\n" },
  "xcodebuild -version": { stdout: "Xcode 27.2\nBuild version 27B52\n" },
  "xcrun swift -version": {
    stdout: "Apple Swift version 6.4.2 (swiftlang-6.4.2.1.9)\nTarget: arm64-apple-macosx27.2.0\n",
  },
  "xcrun --sdk iphonesimulator --show-sdk-version": { stdout: "27.2\n" },
  "xcrun simctl list runtimes --json": {
    stdout: JSON.stringify({ runtimes: [{ name: "iOS 27.2", version: "27.2", platform: "iOS", isAvailable: true }] }),
  },
};
const tools = {
  "java -version": { stderr: 'openjdk version "17.0.21.1" 2026-11-17 LTS\n' },
  "bun --version": { stdout: "1.4.4\n" },
  "node --version": { stdout: "v24.4.0\n" },
};

function context(
  fixture: Fixture,
  results: Record<string, object | undefined>,
  overrides: Partial<ToolchainContext> = {},
) {
  return {
    root: fixture.root,
    exec: fakeExec(results),
    env: { ANDROID_HOME: fixture.path("sdk"), PATH: fixture.path("bin") },
    os: "darwin" as const,
    home: "/home/someone",
    platforms: ["ios", "android"] as const,
    ...overrides,
  };
}

const byId = (checks: Check[], id: string) => checks.filter((entry) => entry.id === id);
const one = (checks: Check[], id: string) => {
  const found = byId(checks, id);
  expect(found, id).toHaveLength(1);
  return found[0]!;
};

describe("doctorToolchain", () => {
  it("passes a complete toolchain and reads each requirement from the project", async () => {
    const fixture = app();
    const checks = await doctorToolchain(context(fixture, { ...xcode, ...tools }));
    expect(checks.filter((entry) => entry.status !== "pass")).toEqual([]);
    expect(one(checks, "toolchain.xcode").message).toContain("Xcode 27.2 (27B52)");
    expect(one(checks, "toolchain.swiftpm").message).toContain("swift-tools-version 6.4 from .nitro/app/Package.swift");
    expect(one(checks, "toolchain.android-ndk").message).toContain(
      "NDK 29.0.14206865 (ndkVersion in android/app/build.gradle.kts, nitro-ui-runtime/android/build.gradle.kts)",
    );
    expect(one(checks, "toolchain.android-cmake").message).toContain("CMake 3.22.1");
    expect(one(checks, "toolchain.jdk").message).toContain("accept 17–23");
  });

  it("fails when xcode-select points at the Command Line Tools", async () => {
    const fixture = app();
    const checks = await doctorToolchain(
      context(fixture, {
        ...tools,
        "xcode-select -p": { stdout: "/Library/Developer/CommandLineTools\n" },
        "xcodebuild -version": { status: 1, stderr: "xcode-select: error: tool 'xcodebuild' requires Xcode" },
      }),
    );
    const entry = one(checks, "toolchain.xcode");
    expect(entry.status).toBe("fail");
    expect(entry.fix).toBe("sudo xcode-select --switch /Applications/Xcode.app/Contents/Developer");
    expect(one(checks, "toolchain.ios-simulator").status).toBe("skip");
  });

  it("asks to accept the Xcode license", async () => {
    const checks = await doctorToolchain(
      context(app(), {
        ...tools,
        ...xcode,
        "xcodebuild -version": { status: 69, stderr: "You have not agreed to the Xcode license agreements." },
      }),
    );
    expect(one(checks, "toolchain.xcode")).toMatchObject({ status: "fail", fix: "sudo xcodebuild -license accept" });
  });

  it("fails a Swift older than the linked packages' swift-tools-version", async () => {
    const checks = await doctorToolchain(
      context(app(), { ...tools, ...xcode, "xcrun swift -version": { stdout: "Apple Swift version 6.0.3\n" } }),
    );
    const entry = one(checks, "toolchain.swiftpm");
    expect(entry.status).toBe("fail");
    expect(entry.message).toContain("Swift 6.0.3 is older than swift-tools-version 6.4");
  });

  it("fails without a simulator runtime for Xcode's SDK", async () => {
    const checks = await doctorToolchain(
      context(app(), {
        ...tools,
        ...xcode,
        "xcrun simctl list runtimes --json": {
          stdout: JSON.stringify({ runtimes: [{ name: "iOS 26.4", version: "26.4", isAvailable: true }] }),
        },
      }),
    );
    expect(one(checks, "toolchain.ios-simulator")).toMatchObject({
      status: "fail",
      fix: "xcodebuild -downloadPlatform iOS",
    });
    expect(one(checks, "toolchain.ios-simulator").message).toContain("installed: 26.4");
  });

  it("skips iOS off macOS", async () => {
    const checks = await doctorToolchain(context(app(), tools, { os: "linux", platforms: ["ios"] }));
    expect(one(checks, "toolchain.xcode").status).toBe("skip");
  });

  it("names the sdkmanager package for a missing NDK, platform and CMake", async () => {
    const fixture = app();
    rmSync(fixture.path("sdk/ndk"), { recursive: true });
    rmSync(fixture.path("sdk/platforms"), { recursive: true });
    rmSync(fixture.path("sdk/cmake"), { recursive: true });
    const checks = await doctorToolchain(context(fixture, tools, { platforms: ["android"] }));
    expect(one(checks, "toolchain.android-ndk")).toMatchObject({
      status: "fail",
      fix: 'sdkmanager "ndk;29.0.14206865"',
    });
    expect(one(checks, "toolchain.android-platform")).toMatchObject({
      status: "fail",
      fix: 'sdkmanager "platforms;android-36"',
    });
    expect(one(checks, "toolchain.android-cmake")).toMatchObject({ status: "fail", fix: 'sdkmanager "cmake;3.22.1"' });
  });

  it("fails without ANDROID_HOME, even when the SDK sits at the default location", async () => {
    const fixture = app();
    const linux = { env: { PATH: "" }, home: fixture.path("home"), os: "linux", platforms: ["android"] } as const;
    const none = await doctorToolchain(context(fixture, tools, linux));
    expect(one(none, "toolchain.android-sdk")).toMatchObject({
      status: "fail",
      fix: 'Install the SDK with Android Studio, then export ANDROID_HOME="$HOME/Android/Sdk"',
    });
    expect(one(none, "toolchain.android-ndk").status).toBe("skip");
    fixture.folder("home/Android/Sdk");
    const found = await doctorToolchain(context(fixture, tools, linux));
    expect(one(found, "toolchain.android-sdk")).toMatchObject({
      status: "fail",
      fix: 'export ANDROID_HOME="$HOME/Android/Sdk"',
    });
  });

  it("warns when adb isn't on PATH", async () => {
    const fixture = app();
    const checks = await doctorToolchain(
      context(fixture, tools, { env: { ANDROID_HOME: fixture.path("sdk"), PATH: "" }, platforms: ["android"] }),
    );
    expect(one(checks, "toolchain.adb")).toMatchObject({
      status: "warn",
      fix: 'export PATH="$ANDROID_HOME/platform-tools:$PATH"',
    });
  });

  it("checks the JDK against the Android Gradle plugin and Gradle", async () => {
    for (const [version, status] of [
      ['openjdk version "11.0.2"', "fail"],
      ['openjdk version "21.0.5"', "pass"],
      ['openjdk version "24"', "fail"],
    ] as const) {
      const checks = await doctorToolchain(
        context(app(), { ...tools, "java -version": { stderr: version } }, { platforms: ["android"] }),
      );
      expect(one(checks, "toolchain.jdk").status, version).toBe(status);
    }
  });

  it("uses JAVA_HOME's java and reports a missing JDK", async () => {
    const fixture = app();
    const checks = await doctorToolchain(
      context(fixture, tools, {
        env: { ANDROID_HOME: fixture.path("sdk"), PATH: fixture.path("bin"), JAVA_HOME: "/nowhere" },
        platforms: ["android"],
      }),
    );
    expect(one(checks, "toolchain.jdk")).toMatchObject({ status: "fail" });
    expect(one(checks, "toolchain.jdk").message).toBe("No JDK at /nowhere/bin/java (JAVA_HOME).");
    expect(one(checks, "toolchain.jdk").fix).toContain('export JAVA_HOME="$(/usr/libexec/java_home -v 17)"');
  });

  it("compares Bun with the packageManager pin", async () => {
    for (const [installed, status] of [
      ["1.4.4", "pass"],
      ["1.4.5", "warn"],
      ["1.3.0", "fail"],
    ] as const) {
      const checks = await doctorToolchain(
        context(app(), { ...tools, "bun --version": { stdout: installed } }, { platforms: [] }),
      );
      const entry = one(checks, "toolchain.package-manager");
      expect(entry.status, installed).toBe(status);
      if (status !== "pass") expect(entry.fix).toBe('curl -fsSL https://bun.sh/install | bash -s "bun-v1.4.4"');
    }
  });

  it("compares Node with .nvmrc", async () => {
    const fixture = app();
    fixture.file(".nvmrc", "24\n");
    const pass = await doctorToolchain(context(fixture, tools, { platforms: [] }));
    expect(one(pass, "toolchain.node")).toMatchObject({ status: "pass" });
    const warn = await doctorToolchain(
      context(fixture, { ...tools, "node --version": { stdout: "v22.1.0" } }, { platforms: [] }),
    );
    expect(one(warn, "toolchain.node")).toMatchObject({ status: "warn", fix: "nvm install 24" });
  });
});

describe("toolchain requirements", () => {
  it("reads the Android requirements from the app and the Nitro UI runtime", () => {
    const requirements = androidRequirements(app().root);
    expect(requirements.compileSdk).toEqual([
      { value: "36", sources: ["android/app/build.gradle.kts", "nitro-ui-runtime/android/build.gradle.kts"] },
    ]);
    expect(requirements.cmake[0]?.value).toBe("3.22.1");
    expect(requirements.java[0]?.value).toBe("17");
    expect(requirements.agp?.value).toBe("8.13.2");
    expect(requirements.gradle?.value).toBe("8.13");
  });

  it("takes the highest swift-tools-version", () => {
    expect(requiredSwiftTools(app().root)).toEqual({ version: "6.4", source: ".nitro/app/Package.swift" });
  });

  it("maps Gradle and AGP releases to Java versions", () => {
    expect(maxJavaForGradle("8.13")).toBe(23);
    expect(maxJavaForGradle("8.14.3")).toBe(24);
    expect(maxJavaForGradle("9.1.0")).toBe(25);
    expect(maxJavaForGradle("9.4")).toBeUndefined();
    expect(minJavaForAgp("8.13.2")).toBe(17);
    expect(minJavaForAgp("7.4.0")).toBe(11);
    expect(javaMajor('java version "1.8.0_311"')).toBe(8);
    expect(javaMajor('openjdk version "17.0.21.1" 2026-11-17 LTS')).toBe(17);
  });

  it("compares versions and ranges", () => {
    expect(compareVersions("6.4", "6.4.0")).toBe(0);
    expect(compareVersions("1.4.10", "1.4.9")).toBe(1);
    expect(satisfies("24.4.0", ">=22")).toBe(true);
    expect(satisfies("24.4.0", "^22.0.0 || ^24.0.0")).toBe(true);
    expect(satisfies("23.1.0", "^22.0.0 || ^24.0.0")).toBe(false);
    expect(satisfies("24.4.0", "24")).toBe(true);
    expect(satisfies("24.4.0", "24.x")).toBe(true);
    expect(satisfies("22.1.0", ">=20 <22")).toBe(false);
    expect(satisfies("0.6.0", "0.6.0")).toBe(true);
    expect(satisfies("0.6.1", "0.6.0")).toBe(false);
    expect(satisfies("0.6.3", "~0.6.0")).toBe(true);
  });

  it("pins the patch of a complete ^0.0.x range, as npm does", () => {
    expect(satisfies("0.0.2", "^0.0.1")).toBe(false);
    expect(satisfies("0.0.1", "^0.0.1")).toBe(true);
    expect(satisfies("0.0.2", "^0.0")).toBe(true);
    expect(satisfies("0.1.0", "^0.0")).toBe(false);
    expect(satisfies("0.1.5", "^0.1.0")).toBe(true);
    expect(satisfies("0.2.0", "^0.1.0")).toBe(false);
    expect(satisfies("1.9.0", "^1.2.0")).toBe(true);
    expect(satisfies("2.0.0", "^1.2.0")).toBe(false);
  });

  it("never matches a comparator with trailing garbage, and still reads prerelease and build suffixes", () => {
    expect(satisfies("1.2.3", ">=1garbage")).toBe(false);
    expect(satisfies("1.2.3", "^1.2.0junk || >=1.x.y")).toBe(false);
    expect(satisfies("1.2.3", ">=1.2.3-beta.1")).toBe(true);
    expect(satisfies("1.2.3", ">=1.2.3+build.7")).toBe(true);
    expect(satisfies("1.2.3", "^1.2.0-rc.1+sha.abc")).toBe(true);
  });
});
