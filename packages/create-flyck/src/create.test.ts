import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
  existsSync,
  readdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { createApp, templateDirectory, validateBundleId } from "./create";

let sandbox: string;
beforeEach(() => {
  sandbox = mkdtempSync(join(tmpdir(), "create-flyck-"));
});
afterEach(() => rmSync(sandbox, { recursive: true, force: true }));

const read = (root: string, path: string) => readFileSync(join(root, path), "utf8");
const json = (root: string, path: string) => JSON.parse(read(root, path)) as Record<string, any>;

describe("createApp", () => {
  test("writes a runnable app: sources, native projects, icon and config", () => {
    const app = createApp({ directory: join(sandbox, "my-app") });
    for (const file of [
      "package.json",
      "app.json",
      "tsconfig.json",
      ".gitignore",
      "README.md",
      "src/router.ts",
      "src/routes/__root.tsx",
      "src/routes/index.tsx",
      "public/icon/icon.png",
      "public/icon/android-foreground.png",
      "ios/NitroUI.xcodeproj/project.pbxproj",
      "ios/NitroUI/AppDelegate.swift",
      "ios/NitroUI/Info.plist",
      "android/settings.gradle.kts",
      "android/app/build.gradle.kts",
      "android/app/src/main/AndroidManifest.xml",
      "android/gradle/wrapper/gradle-wrapper.jar",
    ]) {
      expect(app.files, file).toContain(file);
      expect(existsSync(join(app.root, file)), file).toBe(true);
    }
    expect(statSync(join(app.root, "android/gradlew")).mode & 0o111).not.toBe(0);
    expect(app.files.some((file) => file.startsWith("patches/"))).toBe(false);
  });

  test("substitutes the app name, scheme and bundle id everywhere, leaving no placeholder", () => {
    const app = createApp({ directory: join(sandbox, "Trail_Log") });
    expect(app).toMatchObject({ name: "Trail_Log", bundleId: "com.example.traillog" });
    expect(json(app.root, "package.json").name).toBe("trail-log");
    expect(json(app.root, "app.json").name).toBe("Trail_Log");
    expect(json(app.root, "app.json").bundler.plugins[0][1].linking.schemes).toEqual(["traillog"]);
    expect(read(app.root, "ios/NitroUI.xcodeproj/project.pbxproj")).toContain(
      "PRODUCT_BUNDLE_IDENTIFIER = com.example.traillog;",
    );
    expect(read(app.root, "ios/NitroUI/Info.plist")).toContain("<string>Trail_Log</string>");
    expect(read(app.root, "android/app/build.gradle.kts")).toContain('applicationId = "com.example.traillog"');
    expect(read(app.root, "android/app/build.gradle.kts")).toContain('namespace = "com.example.traillog"');
    expect(read(app.root, "android/app/src/main/res/values/strings.xml")).toContain("Trail_Log");
    expect(read(app.root, "android/settings.gradle.kts")).toContain('rootProject.name = "Trail_Log"');
    expect(read(app.root, "android/app/src/main/java/com/example/traillog/MainActivity.kt")).toContain(
      "package com.example.traillog",
    );
    expect(read(app.root, "src/routes/index.tsx")).toContain("Trail_Log");
    for (const file of app.files) {
      if (/\.(png|jar|keystore)$/.test(file)) continue;
      expect(read(app.root, file), file).not.toMatch(/__[A-Z_]+__/);
      expect(read(app.root, file), file).not.toMatch(/layoutlab/i);
    }
  });

  test("takes an explicit name and bundle id", () => {
    const app = createApp({
      directory: join(sandbox, "x"),
      name: "Orbit",
      bundleId: "dev.acme.orbit",
    });
    expect(app.bundleId).toBe("dev.acme.orbit");
    expect(existsSync(join(app.root, "android/app/src/main/java/dev/acme/orbit/MainActivity.kt"))).toBe(true);
    expect(read(app.root, "ios/NitroUI.xcodeproj/project.pbxproj")).toContain("dev.acme.orbit");
    expect(json(app.root, "package.json").name).toBe("orbit");
  });

  test("depends on flyck, @flyck/ui and @flyck/style and no other @flyck package", () => {
    const manifest = json(createApp({ directory: join(sandbox, "deps") }).root, "package.json");
    const all = { ...manifest.dependencies, ...manifest.devDependencies };
    expect(
      Object.keys(all)
        .filter((name) => name === "flyck" || name.startsWith("@flyck/"))
        .sort(),
    ).toEqual(["@flyck/style", "@flyck/ui", "flyck"]);
    // The starter pins the release it ships with: create-flyck and flyck share one version.
    const own = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")) as { version: string };
    expect(manifest.dependencies.flyck).toBe(own.version);
    for (const name of ["nitro-ui-cli", "nitro-ui-core", "nitro-ui-navigation", "nitro-ui-renderer"]) {
      expect(manifest.dependencies[name], name).toBe("0.6.0");
    }
    expect(manifest.scripts.postinstall).toBe("nitro-ui prepare");
    expect(manifest.patchedDependencies).toBeUndefined();
  });

  test("lets a dependency's range be replaced, and rejects a name it doesn't have", () => {
    const app = createApp({
      directory: join(sandbox, "linked"),
      flyckVersion: "1.2.3",
      specs: { flyck: "file:../flyck.tgz" },
    });
    const manifest = json(app.root, "package.json");
    expect(manifest.dependencies.flyck).toBe("file:../flyck.tgz");
    expect(manifest.dependencies["@flyck/ui"]).toBe("1.2.3");
    expect(() => createApp({ directory: join(sandbox, "bad-spec"), specs: { nope: "1" } })).toThrow(
      /no dependency named nope/,
    );
  });

  test("configures app.json with only flyck/plugin, and the icon", () => {
    const app = createApp({ directory: join(sandbox, "cfg") });
    const plugins = json(app.root, "app.json").bundler.plugins as unknown[][];
    expect(plugins).toHaveLength(1);
    expect(plugins[0]![0]).toBe("flyck/plugin");
    expect(plugins[0]![1]).toMatchObject({ icon: { image: "icon/icon.png" } });
    const png = readFileSync(join(app.root, "public/icon/icon.png"));
    expect(png.readUInt32BE(16)).toBe(1024);
    expect(png.readUInt32BE(20)).toBe(1024);
  });

  test("keeps env files out of git, except the example", () => {
    const lines = read(createApp({ directory: join(sandbox, "env") }).root, ".gitignore").split("\n");
    expect(lines).toContain(".env*");
    expect(lines).toContain("!.env.example");
    expect(lines.indexOf(".env*")).toBeLessThan(lines.indexOf("!.env.example"));
  });

  test("points store releases at flyck release and its upload key, not the debug keystore", () => {
    const app = createApp({ directory: join(sandbox, "signing") });
    const gradle = read(app.root, "android/app/build.gradle.kts");
    const release = gradle.slice(gradle.indexOf('getByName("release")'));
    expect(release).toMatch(/debug keystore.*development only/i);
    expect(read(app.root, "README.md")).toMatch(/flyck release android.*FLYCK_ANDROID_KEYSTORE/i);
  });

  test("sets the tsconfig alias and platform suffixes", () => {
    const app = createApp({ directory: join(sandbox, "ts") });
    const text = read(app.root, "tsconfig.json");
    expect(text).toContain('"moduleSuffixes": [".ios", ".android", ""]');
    expect(text).toContain('"@/*": ["./src/*"]');
    expect(text).toContain("nitro-ui-cli/tsconfig.json");
  });

  test("ignores generated route trees and bundler output but keeps the generated records", () => {
    const lines = read(createApp({ directory: join(sandbox, "ignore") }).root, ".gitignore").split("\n");
    for (const line of [
      "routeTree.gen.ts",
      "routeTree.prelude.gen.ts",
      ".nitro/",
      ".flyck/*",
      "!.flyck/generated-*.json",
      "node_modules/",
    ]) {
      expect(lines, line).toContain(line);
    }
  });

  test("turns on ProMotion in the iOS Info.plist", () => {
    const plist = read(createApp({ directory: join(sandbox, "promotion") }).root, "ios/NitroUI/Info.plist");
    expect(plist).toMatch(/<key>CADisableMinimumFrameDurationOnPhone<\/key>\s*<true\/>/);
  });

  test("routes: a root, one index route and a router entry that uses the generated tree", () => {
    const app = createApp({ directory: join(sandbox, "routes") });
    expect(read(app.root, "src/routes/__root.tsx")).toContain("createRootRoute");
    expect(read(app.root, "src/routes/index.tsx")).toContain('createFileRoute("/")');
    expect(read(app.root, "src/router.ts")).toContain('from "./routeTree.gen"');
    // flyck serves the bundle entry from the router file, so the starter has no index.tsx.
    expect(existsSync(join(app.root, "src/index.tsx"))).toBe(false);
    expect(readdirSync(join(app.root, "src/routes")).sort()).toEqual(["__root.tsx", "index.tsx"]);
  });

  test("refuses a folder that already has files, and leaves them alone", () => {
    const target = join(sandbox, "taken");
    mkdirSync(target);
    writeFileSync(join(target, "notes.txt"), "keep me");
    expect(() => createApp({ directory: target })).toThrow(/not empty/);
    expect(readdirSync(target)).toEqual(["notes.txt"]);
    expect(read(target, "notes.txt")).toBe("keep me");
  });

  test("accepts an empty folder, one holding only .git, and a path that doesn't exist yet", () => {
    const empty = join(sandbox, "empty");
    mkdirSync(empty);
    expect(createApp({ directory: empty }).files.length).toBeGreaterThan(10);
    const git = join(sandbox, "with-git");
    mkdirSync(join(git, ".git"), { recursive: true });
    expect(createApp({ directory: git }).root).toBe(git);
    expect(createApp({ directory: join(sandbox, "deep", "nested", "app") }).name).toBe("app");
  });

  test("refuses a file where the folder should be", () => {
    const file = join(sandbox, "taken");
    writeFileSync(file, "x");
    expect(() => createApp({ directory: file })).toThrow(/not a folder/);
  });

  test.each(["", "1app", "my app", "my.app", "-app", "app/../x", "a".repeat(41), "naïve", "app;rm"])(
    "rejects the invalid name %j and creates nothing",
    (name) => {
      const target = join(sandbox, "named");
      expect(() => createApp({ directory: target, name })).toThrow(/can't name an app/);
      expect(existsSync(target)).toBe(false);
    },
  );

  test("rejects an invalid folder-derived name", () => {
    expect(() => createApp({ directory: join(sandbox, "9lives") })).toThrow(/can't name an app/);
  });

  test.each([
    "com",
    "Com.Example.App",
    "com.example.1app",
    "com.example.class",
    "com..app",
    "com.example.my_app",
    "com.example.-app",
    "com.example.",
  ])("rejects the invalid bundle id %j", (bundleId) => {
    expect(() => validateBundleId(bundleId)).toThrow(/bundle id/);
    expect(() => createApp({ directory: join(sandbox, "b"), bundleId })).toThrow(/bundle id/);
    expect(existsSync(join(sandbox, "b"))).toBe(false);
  });

  test("a hyphenated bundle id keeps its hyphen on iOS and becomes an underscore in the Android package", () => {
    const app = createApp({ directory: join(sandbox, "hyphen"), bundleId: "com.acme-labs.my-app" });
    expect(app.bundleId).toBe("com.acme-labs.my-app");
    expect(read(app.root, "ios/NitroUI.xcodeproj/project.pbxproj")).toContain(
      "PRODUCT_BUNDLE_IDENTIFIER = com.acme-labs.my-app;",
    );
    const gradle = read(app.root, "android/app/build.gradle.kts");
    expect(gradle).toContain('namespace = "com.acme_labs.my_app"');
    expect(gradle).toContain('applicationId = "com.acme_labs.my_app"');
    expect(read(app.root, "android/app/src/main/java/com/acme_labs/my_app/MainActivity.kt")).toContain(
      "package com.acme_labs.my_app",
    );
  });

  test("an app named after a reserved word gets a clear error instead of a broken Kotlin package", () => {
    expect(() => createApp({ directory: join(sandbox, "class") })).toThrow(/bundle id/);
    expect(createApp({ directory: join(sandbox, "class2"), bundleId: "com.example.classy" }).bundleId).toBe(
      "com.example.classy",
    );
  });

  test("a name whose URL scheme or default bundle id is reserved is rejected against the name, writing nothing", () => {
    for (const name of ["data", "File", "about", "content"]) {
      expect(() => createApp({ directory: join(sandbox, name) })).toThrow(
        new RegExp(`"${name}" can't name an app.*scheme`),
      );
      expect(existsSync(join(sandbox, name))).toBe(false);
    }
    expect(() => createApp({ directory: join(sandbox, "new") })).toThrow(/"new" can't name an app.*--bundle-id/);
    expect(createApp({ directory: join(sandbox, "new"), bundleId: "com.example.fresh" }).bundleId).toBe(
      "com.example.fresh",
    );
  });

  test("never writes into the template", () => {
    const before = readdirSync(templateDirectory(), { recursive: true }).length;
    createApp({ directory: join(sandbox, "pristine") });
    expect(readdirSync(templateDirectory(), { recursive: true }).length).toBe(before);
  });
});
