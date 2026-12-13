import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import {
  androidSigning,
  bumpVersion,
  easBuildConfig,
  easJson,
  gradleArguments,
  iosSigning,
  parseReleaseArgs,
  release,
  releaseVersion,
  slimCMake,
  versionInitScript,
  withReleaseVersion,
} from "./release";

it("rejects invalid app names before generating artifacts or EAS files", () => {
  const root = mkdtempSync(join(tmpdir(), "flyck-release-name-"));
  try {
    for (const name of [{ title: "Demo" }, "   "]) {
      writeFileSync(join(root, "app.json"), JSON.stringify({ name }));
      expect(() => release(root, ["--eas", "--dry-run"])).toThrow(/"name" must be a non-empty string/);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("bumpVersion", () => {
  it("raises one part and resets the lower ones", () => {
    expect(bumpVersion("1.2.3", "patch")).toBe("1.2.4");
    expect(bumpVersion("1.2.3", "minor")).toBe("1.3.0");
    expect(bumpVersion("1.2.3", "major")).toBe("2.0.0");
  });
  it("rejects a version that isn't major.minor.patch", () => {
    expect(() => bumpVersion("1.2", "patch")).toThrow(/1\.2\.3/);
    expect(() => bumpVersion("1.2.3-beta", "patch")).toThrow();
  });
});

describe("parseReleaseArgs", () => {
  it("reads the platform and flags", () => {
    expect(parseReleaseArgs(["android", "--bump", "minor", "--apk", "--unsigned"])).toMatchObject({
      platform: "android",
      bump: "minor",
      apk: true,
      unsigned: true,
    });
    expect(
      parseReleaseArgs(["ios", "--build-number", "42", "--export-method", "ad-hoc", "--team-id", "ABC"]),
    ).toMatchObject({
      platform: "ios",
      buildNumber: 42,
      exportMethod: "release-testing",
      teamId: "ABC",
    });
  });
  it("allows --eas without a platform", () => {
    expect(parseReleaseArgs(["--eas"])).toMatchObject({ eas: true, platform: undefined });
  });
  it("rejects bad input", () => {
    expect(() => parseReleaseArgs([])).toThrow(/Usage/);
    expect(() => parseReleaseArgs(["ios", "android"])).toThrow(/one platform/);
    expect(() => parseReleaseArgs(["ios", "--bump", "huge"])).toThrow(/patch, minor or major/);
    expect(() => parseReleaseArgs(["ios", "--bump"])).toThrow(/needs a value/);
    expect(() => parseReleaseArgs(["ios", "--build-number", "0"])).toThrow(/positive integer/);
    expect(() => parseReleaseArgs(["ios", "--apk"])).toThrow(/android only/);
    expect(() => parseReleaseArgs(["ios", "--export-method", "store"])).toThrow(/unknown export method/);
    expect(() => parseReleaseArgs(["web"])).toThrow(/unknown argument/);
  });
});

describe("releaseVersion", () => {
  it("increments the platform's build number and keeps the version without --bump", () => {
    const app = { version: "1.4.0", ios: { buildNumber: 7 }, android: { versionCode: 12 } };
    expect(releaseVersion(app, "ios", {})).toEqual({ version: "1.4.0", buildNumber: 8 });
    expect(releaseVersion(app, "android", { bump: "patch" })).toEqual({ version: "1.4.1", buildNumber: 13 });
    expect(releaseVersion(app, "android", { buildNumber: 99 })).toEqual({ version: "1.4.0", buildNumber: 99 });
  });
  it("starts at 1.0.0 and build 1 when app.json has neither", () => {
    expect(releaseVersion({}, "android", {})).toEqual({ version: "1.0.0", buildNumber: 1 });
  });
  it("rejects malformed stored values", () => {
    expect(() => releaseVersion({ version: 2 }, "ios", {})).toThrow(/string/);
    expect(() => releaseVersion({ ios: { buildNumber: "3" } }, "ios", {})).toThrow(/whole number/);
  });
  it("writes the result back beside the other keys", () => {
    const app = { name: "App", version: "1.0.0", android: { module: "app", versionCode: 1 } };
    expect(withReleaseVersion(app, "android", { version: "1.1.0", buildNumber: 2 })).toEqual({
      name: "App",
      version: "1.1.0",
      android: { module: "app", versionCode: 2 },
    });
  });
});

describe("signing", () => {
  const keystore = {
    FLYCK_ANDROID_KEYSTORE: "/tmp/upload.jks",
    FLYCK_ANDROID_KEYSTORE_PASSWORD: "store",
    FLYCK_ANDROID_KEY_ALIAS: "upload",
    FLYCK_ANDROID_KEY_PASSWORD: "key",
  };
  it("reads all four Android variables or none", () => {
    expect(androidSigning({})).toBeUndefined();
    expect(androidSigning(keystore)?.keyAlias).toBe("upload");
    expect(() => androidSigning({ FLYCK_ANDROID_KEYSTORE: "/tmp/upload.jks" })).toThrow(/FLYCK_ANDROID_KEY_ALIAS/);
  });
  it("passes the version and key to Gradle as injected properties", () => {
    const args = gradleArguments(
      "app",
      false,
      { version: "2.0.0", buildNumber: 5 },
      androidSigning(keystore),
      "/tmp/v.gradle",
    );
    expect(args[0]).toBe(":app:bundleRelease");
    expect(args).toContain("-Pflyck.versionCode=5");
    expect(args).toContain("-Pandroid.injected.signing.key.alias=upload");
    expect(gradleArguments("app", true, { version: "2.0.0", buildNumber: 5 }, undefined, "/tmp/v.gradle")).toEqual([
      ":app:assembleRelease",
      "--init-script",
      "/tmp/v.gradle",
      "-Pflyck.versionCode=5",
      "-Pflyck.versionName=2.0.0",
    ]);
  });
  it("needs a team for iOS and an App Store Connect key in full", () => {
    expect(iosSigning({}, {})).toBeUndefined();
    expect(iosSigning({ FLYCK_IOS_TEAM_ID: "T" }, {})).toEqual({
      teamId: "T",
      exportMethod: "app-store-connect",
      apiKey: undefined,
    });
    expect(iosSigning({ FLYCK_IOS_EXPORT_METHOD: "development" }, { teamId: "T" })?.exportMethod).toBe("debugging");
    expect(() => iosSigning({ FLYCK_IOS_TEAM_ID: "T", FLYCK_ASC_KEY_ID: "K" }, {})).toThrow(/together/);
  });
});

describe("easBuildConfig", () => {
  it("runs flyck release and uploads the artifact", () => {
    const yml = easBuildConfig("android");
    expect(yml).toContain("bunx flyck release android\n");
    expect(yml).toContain("dist/release/android/*.aab");
    expect(yml).toContain('rm -f "$HOME/.gradle/init.gradle"');
    expect(yml).toContain("path: ${ steps.release.artifact }");
  });

  it("builds an unsigned APK and a simulator app for preview", () => {
    expect(easBuildConfig("android", "preview")).toContain("flyck release android --apk --unsigned");
    const ios = easBuildConfig("ios", "preview");
    expect(ios).toContain("-sdk iphonesimulator");
    expect(ios).toContain("CODE_SIGNING_ALLOWED=NO");
    expect(easJson().build.preview.ios).toMatchObject({ simulator: true, withoutCredentials: true });
  });
});

describe("release native size settings", () => {
  it("builds arm64 only and slims the runtime by default", () => {
    const args = parseReleaseArgs(["android"]);
    expect(args.abis).toBe("arm64-v8a");
    expect(args.slimNative).toBe(true);
    const gradle = gradleArguments("app", false, { version: "1.0.0", buildNumber: 2 }, undefined, "/i.gradle", {
      abis: args.abis,
      slimCMake: "/s.cmake",
    });
    expect(gradle).toContain("-PnitroUIAbis=arm64-v8a");
    expect(gradle).toContain("-Pflyck.slimCMake=/s.cmake");
  });
  it("takes an ABI list and an opt-out", () => {
    const args = parseReleaseArgs(["android", "--abis", "arm64-v8a, x86_64", "--no-slim-native", "--report-size"]);
    expect(args).toMatchObject({ abis: "arm64-v8a,x86_64", slimNative: false, reportSize: true });
    expect(() => parseReleaseArgs(["android", "--abis", "mips"])).toThrow(/--abis/);
    expect(() => parseReleaseArgs(["ios", "--abis", "x86_64"])).toThrow(/android only/);
    expect(parseReleaseArgs(["ios", "--no-slim-native"]).slimNative).toBe(false);
  });
  it("exports only JNI_OnLoad from the runtime", () => {
    expect(slimCMake).toContain("global: JNI_OnLoad; local: *;");
    expect(slimCMake).toContain("--gc-sections");
    expect(versionInitScript).toContain('project.path == ":runtime"');
  });
});
