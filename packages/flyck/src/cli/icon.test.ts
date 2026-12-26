import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseIcon, type IconOptions } from "../plugin/icon";
import { applySplash } from "../cli-kit/apply";
import { applyIcon, doctorIcon, planIcon, readPng, resolveInsideRoot, withAppIconSetting } from "./icon";

const fixture = join(import.meta.dirname, "__fixtures__/app");
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const has = (path: string) => existsSync(join(root, path));

/** A PNG with only its signature, IHDR and IEND chunks: enough for the header reader. */
function png(width: number, height: number, colorType = 2, extra: string[] = []) {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    return Buffer.concat([length, Buffer.from(type, "latin1"), data, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    ...extra.map((type) => chunk(type, Buffer.alloc(1))),
    chunk("IDAT", Buffer.alloc(2)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const PBXPROJ = `// !$*UTF8*$!
{
\tobjects = {
\t\tAAAA /* Debug */ = {
\t\t\tisa = XCBuildConfiguration;
\t\t\tbuildSettings = {
\t\t\t\tCODE_SIGN_STYLE = Automatic;
\t\t\t\tPRODUCT_NAME = "$(TARGET_NAME)";
\t\t\t};
\t\t\tname = Debug;
\t\t};
\t\tBBBB /* Project Debug */ = {
\t\t\tisa = XCBuildConfiguration;
\t\t\tbuildSettings = {
\t\t\t\tSDKROOT = iphoneos;
\t\t\t};
\t\t\tname = Debug;
\t\t};
\t};
}
`;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-icon-"));
  cpSync(fixture, root, { recursive: true });
  mkdirSync(join(root, "ios/App.xcodeproj"), { recursive: true });
  writeFileSync(join(root, "ios/App.xcodeproj/project.pbxproj"), PBXPROJ);
  const assets = join(root, "assets");
  mkdirSync(assets, { recursive: true });
  writeFileSync(join(assets, "icon.png"), png(1024, 1024));
  writeFileSync(join(assets, "icon-dark.png"), png(1024, 1024, 6));
  writeFileSync(join(assets, "icon-tinted.png"), png(1024, 1024, 4));
  writeFileSync(join(assets, "foreground.png"), png(432, 432, 6));
  writeFileSync(join(assets, "monochrome.png"), png(432, 432, 6));
  writeFileSync(join(assets, "background.png"), png(432, 432));
  writeFileSync(join(assets, "notification.png"), png(96, 96, 6));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const full: IconOptions = {
  image: "./assets/icon.png",
  ios: { dark: "./assets/icon-dark.png", tinted: "./assets/icon-tinted.png" },
  android: { foreground: "./assets/foreground.png", background: "#3a2a6b", monochrome: "./assets/monochrome.png" },
};
const run = (icon: IconOptions | undefined, notification?: string) =>
  applyIcon(root, planIcon(root, icon, notification));
const appiconset = "ios/App/Assets.xcassets/AppIcon.appiconset";
const res = "android/app/src/main/res";
const manifest = "android/app/src/main/AndroidManifest.xml";

describe("options", () => {
  test("a missing image, a non-PNG path, a bad background and an unknown key fail", () => {
    expect(() => parseIcon({})).toThrow(/icon"\.image must be a path to a \.png file/);
    expect(() => parseIcon({ image: "icon.svg" })).toThrow(/\.png/);
    expect(() => parseIcon({ image: "a.png", android: { background: "red" } })).toThrow(/#rrggbb/);
    expect(() => parseIcon({ image: "a.png", ios: { light: "a.png" } })).toThrow(/Unknown .*"ios\.light"/);
  });
});

describe("generation", () => {
  test("image alone fills the iOS icon and the Android foreground, on a white background", () => {
    run({ image: "./assets/icon.png" });
    const contents = JSON.parse(read(`${appiconset}/Contents.json`));
    expect(contents.images).toEqual([
      { filename: "AppIcon.png", idiom: "universal", platform: "ios", size: "1024x1024" },
    ]);
    expect(readFileSync(join(root, `${appiconset}/AppIcon.png`))).toEqual(readFileSync(join(root, "assets/icon.png")));
    expect(readFileSync(join(root, `${res}/mipmap-xxxhdpi/flyck_icon_foreground.png`))).toEqual(
      readFileSync(join(root, "assets/icon.png")),
    );
    expect(read(`${res}/values/flyck_icon.xml`)).toContain('<color name="flyck_icon_background">#ffffff</color>');
    expect(read(`${res}/mipmap-anydpi-v26/flyck_icon.xml`)).not.toContain("<monochrome");
    expect(read("ios/App.xcodeproj/project.pbxproj")).toContain("ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;");
    expect(read(manifest)).toMatch(
      /<application android:icon="@mipmap\/flyck_icon" android:roundIcon="@mipmap\/flyck_icon_round"/,
    );
  });

  test("per-platform overrides win: dark and tinted appearances, foreground, colour and monochrome", () => {
    run(full);
    const contents = JSON.parse(read(`${appiconset}/Contents.json`));
    expect(contents.images.map((image: { appearances?: unknown }) => image.appearances)).toEqual([
      undefined,
      [{ appearance: "luminosity", value: "dark" }],
      [{ appearance: "luminosity", value: "tinted" }],
    ]);
    expect(has(`${appiconset}/AppIcon-dark.png`) && has(`${appiconset}/AppIcon-tinted.png`)).toBe(true);
    expect(readFileSync(join(root, `${res}/mipmap-xxxhdpi/flyck_icon_foreground.png`))).toEqual(
      readFileSync(join(root, "assets/foreground.png")),
    );
    for (const name of ["flyck_icon.xml", "flyck_icon_round.xml"]) {
      const xml = read(`${res}/mipmap-anydpi-v26/${name}`);
      expect(xml).toContain('<background android:drawable="@color/flyck_icon_background" />');
      expect(xml).toContain('<foreground android:drawable="@mipmap/flyck_icon_foreground" />');
      expect(xml).toContain('<monochrome android:drawable="@mipmap/flyck_icon_monochrome" />');
    }
    expect(read(`${res}/values/flyck_icon.xml`)).toContain(">#3a2a6b<");
  });

  test("an image background replaces the colour resource", () => {
    run({ ...full, android: { ...full.android, background: "./assets/background.png" } });
    expect(read(`${res}/mipmap-anydpi-v26/flyck_icon.xml`)).toContain(
      'android:drawable="@mipmap/flyck_icon_background"',
    );
    expect(has(`${res}/mipmap-xxxhdpi/flyck_icon_background.png`)).toBe(true);
    expect(has(`${res}/values/flyck_icon.xml`)).toBe(false);
  });

  test("the notification icon becomes the flyck_notification_icon drawable", () => {
    run(undefined, "./assets/notification.png");
    expect(has(`${res}/drawable-xxxhdpi/flyck_notification_icon.png`)).toBe(true);
    run(undefined);
    expect(has(`${res}/drawable-xxxhdpi/flyck_notification_icon.png`)).toBe(false);
  });

  test("an existing android:icon is replaced, and the project setting is added once per target", () => {
    writeFileSync(
      join(root, manifest),
      read(manifest).replace("<application", '<application android:icon="@drawable/old"'),
    );
    run(full);
    expect(read(manifest)).not.toContain("@drawable/old");
    const pbx = read("ios/App.xcodeproj/project.pbxproj");
    expect(pbx.match(/ASSETCATALOG_COMPILER_APPICON_NAME/g)).toHaveLength(1);
  });
});

describe("validation", () => {
  test("malformed PNGs are rejected: a bogus IHDR length, a truncated file and a missing IEND", () => {
    const bogus = Buffer.alloc(33);
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(bogus, 0);
    bogus.writeUInt32BE(0xffffffff, 8);
    bogus.write("IHDR", 12, "latin1");
    bogus.writeUInt32BE(1024, 16);
    bogus.writeUInt32BE(1024, 20);
    bogus[24] = 8;
    bogus[25] = 2;
    expect(readPng(bogus)).toBeUndefined();
    const whole = png(1024, 1024);
    expect(readPng(whole)).toEqual({ width: 1024, height: 1024, alpha: false });
    expect(readPng(whole.subarray(0, whole.length - 10))).toBeUndefined();
    expect(readPng(whole.subarray(0, whole.length - 12))).toBeUndefined();
    const noData = Buffer.concat([whole.subarray(0, 33), whole.subarray(whole.length - 12)]);
    expect(readPng(noData)).toBeUndefined();
    writeFileSync(join(root, "assets/icon.png"), bogus);
    expect(() => planIcon(root, { image: "./assets/icon.png" })).toThrow(/is not a PNG file/);
  });

  test("a wrong-size iOS icon fails naming the file and the size", () => {
    writeFileSync(join(root, "assets/icon.png"), png(512, 512));
    expect(() => planIcon(root, full)).toThrow(
      /icon\.image "\.\/assets\/icon\.png" is 512×512; the iOS icon must be 1024×1024/,
    );
  });

  test("alpha in the iOS icon fails, as an alpha channel or a transparency chunk; dark and tinted may have it", () => {
    writeFileSync(join(root, "assets/icon.png"), png(1024, 1024, 6));
    expect(() => planIcon(root, full)).toThrow(/has an alpha channel; the iOS icon must be opaque/);
    writeFileSync(join(root, "assets/icon.png"), png(1024, 1024, 2, ["tRNS"]));
    expect(() => planIcon(root, full)).toThrow(/alpha channel/);
  });

  test("a non-square or too-small Android foreground fails", () => {
    writeFileSync(join(root, "assets/foreground.png"), png(432, 400, 6));
    expect(() => planIcon(root, full)).toThrow(/android\.foreground .* is 432×400; .*square and at least 432×432/);
    writeFileSync(join(root, "assets/foreground.png"), png(300, 300, 6));
    expect(() => planIcon(root, full)).toThrow(/300×300/);
  });

  test("a notification icon without alpha fails, and a file that is not a PNG fails", () => {
    writeFileSync(join(root, "assets/notification.png"), png(96, 96));
    expect(() => planIcon(root, undefined, "./assets/notification.png")).toThrow(/white on a transparent background/);
    writeFileSync(join(root, "assets/icon.png"), "not a png");
    expect(() => planIcon(root, full)).toThrow(/is not a PNG file/);
  });

  test("the header reader reports size and alpha", () => {
    expect(readPng(png(10, 20, 6))).toEqual({ width: 10, height: 20, alpha: true });
    expect(readPng(png(10, 20, 2))).toEqual({ width: 10, height: 20, alpha: false });
    expect(readPng(Buffer.from("GIF89a"))).toBeUndefined();
  });
});

describe("paths stay inside the app folder", () => {
  test("parent segments, absolute paths elsewhere and symlinks out are rejected", () => {
    const outside = mkdtempSync(join(tmpdir(), "flyck-icon-outside-"));
    try {
      writeFileSync(join(outside, "icon.png"), png(1024, 1024));
      expect(() => planIcon(root, { image: "../icon.png" })).toThrow(/is outside the app folder/);
      expect(() => planIcon(root, { image: join(outside, "icon.png") })).toThrow(/is outside the app folder/);
      expect(() => planIcon(root, { image: "assets/../../icon.png" })).toThrow(/is outside the app folder/);
      symlinkSync(join(outside, "icon.png"), join(root, "assets/linked.png"));
      expect(() => planIcon(root, { image: "assets/linked.png" })).toThrow(/links outside the app folder/);
      expect(() => planIcon(root, undefined, "../bell.png")).toThrow(/notifications icon "\.\.\/bell\.png" is outside/);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  test("an absolute path inside the root is fine, and a missing file is named", () => {
    expect(resolveInsideRoot(root, join(root, "assets/icon.png"), "x")).toBe(join(root, "assets/icon.png"));
    expect(() => resolveInsideRoot(root, "assets/missing.png", "icon.image")).toThrow(
      /icon\.image "assets\/missing\.png" does not exist/,
    );
  });
});

describe("writes and removals stay inside the app folder", () => {
  let outside: string;
  beforeEach(() => {
    outside = mkdtempSync(join(tmpdir(), "flyck-icon-outside-"));
  });
  afterEach(() => rmSync(outside, { recursive: true, force: true }));
  const link = (target: string, path: string) => {
    rmSync(join(root, path), { recursive: true, force: true });
    mkdirSync(dirname(join(root, path)), { recursive: true });
    symlinkSync(target, join(root, path));
  };

  test("a symlinked output folder is refused before anything is written through it", () => {
    link(outside, `${res}/mipmap-xxxhdpi`);
    expect(() => run(full)).toThrow(/mipmap-xxxhdpi.*outside the app folder/);
    expect(readdirSync(outside)).toEqual([]);
  });

  test("a symlinked output file is refused, and its target is left as it was", () => {
    writeFileSync(join(outside, "victim.xml"), "keep");
    link(join(outside, "victim.xml"), `${res}/values/flyck_icon.xml`);
    expect(() => run(full)).toThrow(/flyck_icon\.xml.*outside the app folder/);
    expect(readFileSync(join(outside, "victim.xml"), "utf8")).toBe("keep");
  });

  test("a stale file reached through a symlinked folder is not deleted", () => {
    run(full);
    writeFileSync(join(outside, "flyck_icon_monochrome.png"), "keep");
    link(outside, `${res}/mipmap-xxxhdpi`);
    expect(() => run({ ...full, android: { ...full.android, monochrome: undefined } })).toThrow(
      /outside the app folder/,
    );
    expect(readFileSync(join(outside, "flyck_icon_monochrome.png"), "utf8")).toBe("keep");
  });

  test("a stale file that is a symlink out of the app is not deleted", () => {
    run(full);
    writeFileSync(join(outside, "dark.png"), "keep");
    link(join(outside, "dark.png"), `${appiconset}/AppIcon-dark.png`);
    expect(() => run({ ...full, ios: { tinted: full.ios!.tinted! } })).toThrow(
      /AppIcon-dark\.png.*outside the app folder/,
    );
    expect(existsSync(join(root, `${appiconset}/AppIcon-dark.png`))).toBe(true);
    expect(readFileSync(join(outside, "dark.png"), "utf8")).toBe("keep");
  });

  test("emptying the app folder never removes the app folder or the folder above it", () => {
    const app = join(outside, "app");
    mkdirSync(join(app, ".flyck"), { recursive: true });
    writeFileSync(join(app, "icon.png"), "x");
    writeFileSync(join(app, ".flyck/generated-icons.json"), "{}");
    applyIcon(app, { outputs: [], removals: [join(app, "icon.png"), join(app, ".flyck/generated-icons.json")] });
    expect(existsSync(join(app, "icon.png"))).toBe(false);
    expect(existsSync(join(app, ".flyck"))).toBe(false);
    expect(readdirSync(app)).toEqual([]);
    expect(readdirSync(outside)).toEqual(["app"]);
  });

  test("the shared writer used by splash and subscribers refuses a symlinked folder too", () => {
    link(outside, "ios/App");
    expect(() => applySplash(root, [{ path: join(root, "ios/App/FlyckSubscribers.swift"), text: "x" }])).toThrow(
      /outside the app folder/,
    );
    expect(readdirSync(outside)).toEqual([]);
  });
});

describe("lifecycle", () => {
  test("a second run writes nothing", () => {
    expect(run(full, "./assets/notification.png").length).toBeGreaterThan(0);
    expect(run(full, "./assets/notification.png")).toEqual([]);
  });

  test("removing ios.dark or android.monochrome removes their generated files", () => {
    run(full);
    run({ ...full, ios: { tinted: full.ios!.tinted! }, android: { ...full.android, monochrome: undefined } });
    expect(has(`${appiconset}/AppIcon-dark.png`)).toBe(false);
    expect(has(`${appiconset}/AppIcon-tinted.png`)).toBe(true);
    expect(read(`${appiconset}/Contents.json`)).not.toContain('"dark"');
    expect(has(`${res}/mipmap-xxxhdpi/flyck_icon_monochrome.png`)).toBe(false);
    expect(read(`${res}/mipmap-anydpi-v26/flyck_icon.xml`)).not.toContain("<monochrome");
  });

  test("removing icon removes the whole set, the project setting and the manifest attributes", () => {
    run(full);
    const removed = run(undefined);
    expect(removed.length).toBeGreaterThan(0);
    expect(has("ios/App/Assets.xcassets")).toBe(false);
    expect(has(`${res}/mipmap-anydpi-v26`)).toBe(false);
    expect(has(`${res}/mipmap-xxxhdpi`)).toBe(false);
    expect(has(`${res}/values/flyck_icon.xml`)).toBe(false);
    expect(read("ios/App.xcodeproj/project.pbxproj")).toBe(PBXPROJ);
    expect(read(manifest)).not.toMatch(/android:(icon|roundIcon)=/);
    expect(run(undefined)).toEqual([]);
  });

  test("an asset catalog's own Contents.json is kept when the icon set goes", () => {
    const catalog = "ios/App/Assets.xcassets/Contents.json";
    mkdirSync(join(root, "ios/App/Assets.xcassets"), { recursive: true });
    const metadata = '{"info":{"author":"xcode","version":1},"properties":{"provides-namespace":true}}';
    writeFileSync(join(root, catalog), metadata);
    run(full);
    run(undefined);
    expect(has(appiconset)).toBe(false);
    expect(read(catalog)).toBe(metadata);
  });

  test("files with the reserved names that setup did not write are never deleted", () => {
    mkdirSync(join(root, `${res}/values`), { recursive: true });
    mkdirSync(join(root, `${res}/mipmap-xxxhdpi`), { recursive: true });
    writeFileSync(join(root, `${res}/values/flyck_icon.xml`), "<resources/>");
    writeFileSync(join(root, `${res}/mipmap-xxxhdpi/flyck_icon_foreground.png`), "mine");
    expect(run(undefined)).toEqual([]);
    expect(read(`${res}/values/flyck_icon.xml`)).toBe("<resources/>");
    expect(read(`${res}/mipmap-xxxhdpi/flyck_icon_foreground.png`)).toBe("mine");
  });

  test("an icon set or launcher icon the app made by hand is left alone without the option", () => {
    mkdirSync(join(root, appiconset), { recursive: true });
    writeFileSync(join(root, `${appiconset}/Contents.json`), '{"images":[],"info":{"author":"xcode"}}');
    writeFileSync(
      join(root, manifest),
      read(manifest).replace("<application", '<application android:icon="@mipmap/mine"'),
    );
    const pbx = withAppIconSetting(PBXPROJ, true);
    writeFileSync(join(root, "ios/App.xcodeproj/project.pbxproj"), pbx);
    expect(run(undefined)).toEqual([]);
    expect(read(manifest)).toContain("@mipmap/mine");
    expect(read("ios/App.xcodeproj/project.pbxproj")).toBe(pbx);
  });
});

describe("withAppIconSetting", () => {
  const config = (id: string, name: string) =>
    `\t\t${id} /* ${name} */ = {\n\t\t\tisa = XCBuildConfiguration;\n\t\t\tbuildSettings = {\n\t\t\t\tPRODUCT_NAME = "$(TARGET_NAME)";\n\t\t\t};\n\t\t\tname = Debug;\n\t\t};\n`;
  const target = (id: string, list: string, type: string) =>
    `\t\t${id} /* T */ = {\n\t\t\tisa = PBXNativeTarget;\n\t\t\tbuildConfigurationList = ${list} /* Build configuration list for PBXNativeTarget "T" */;\n\t\t\tproductType = "com.apple.product-type.${type}";\n\t\t};\n`;
  const list = (id: string, configuration: string) =>
    `\t\t${id} /* list */ = {\n\t\t\tisa = XCConfigurationList;\n\t\t\tbuildConfigurations = (\n\t\t\t\t${configuration} /* Debug configuration for PBXNativeTarget "T" */,\n\t\t\t);\n\t\t};\n`;
  const project = `// !$*UTF8*$!\n{\n\tobjects = {\n${target("T1", "L1", "application")}${target("T2", "L2", "app-extension")}${list("L1", "C1")}${list("L2", "C2")}${config("C1", "App Debug")}${config("C2", "Widget Debug")}\t};\n}\n`;

  test("sets the app icon only in the application target's configurations, not an extension's", () => {
    const next = withAppIconSetting(project, true);
    const block = (id: string) => {
      const start = next.indexOf(`\t\t${id} /* ${id === "C1" ? "App" : "Widget"} Debug */ = {`);
      return next.slice(start, next.indexOf("name = Debug;", start));
    };
    expect(block("C1")).toContain("ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;");
    expect(block("C2")).not.toContain("ASSETCATALOG_COMPILER_APPICON_NAME");
    expect(withAppIconSetting(next, false)).toBe(project);
  });
});

describe("doctor", () => {
  test("warns with no icon, and reports stale files until setup runs", () => {
    expect(doctorIcon(root, undefined).warnings[0]).toMatch(/the app has no icon/);
    expect(doctorIcon(root, full).warnings).toEqual([]);
    expect(doctorIcon(root, full).problems.length).toBeGreaterThan(0);
    run(full);
    expect(doctorIcon(root, full).problems).toEqual([]);
    expect(doctorIcon(root, undefined).problems.some((line) => line.includes("no longer configured"))).toBe(true);
  });
});
