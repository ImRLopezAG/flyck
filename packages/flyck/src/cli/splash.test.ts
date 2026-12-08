import { copyFileSync, cpSync, existsSync, writeFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rolldown } from "rolldown";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import flyck from "../plugin/index";
import { applySplash } from "../cli-kit/apply";
import { planSplash, readSplashOptions, runSplash } from "./splash";

const fixture = join(import.meta.dirname, "__fixtures__/app");
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-splash-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const run = () => applySplash(root, planSplash(root, readSplashOptions(root)));

describe("flyck splash", () => {
  test("writes the storyboard, the asset catalog, the Android theme and the assets from app.json", () => {
    run();
    expect(read("ios/App/launch_screen.storyboard")).toContain('launchScreen="YES"');
    expect(read("ios/App/launch_screen.storyboard")).toContain('image="LaunchScreenImage"');
    const color = JSON.parse(read("ios/App/LaunchScreen.xcassets/LaunchScreenBackground.colorset/Contents.json"));
    expect(color.colors[0].color.components).toMatchObject({ red: "0.063", green: "0.125", blue: "0.188" });
    expect(color.colors[1].appearances).toEqual([{ appearance: "luminosity", value: "dark" }]);
    expect(
      existsSync(join(root, "ios/App/LaunchScreen.xcassets/LaunchScreenImage.imageset/LaunchScreenImage-dark.png")),
    ).toBe(true);
    expect(read("ios/App/Info.plist")).toMatch(/<key>UILaunchStoryboardName<\/key>\s*<string>launch_screen<\/string>/);
    expect(read("ios/App/Info.plist")).not.toContain("UILaunchScreen<");
    const theme = read("android/app/src/main/res/values/flyck_splash.xml");
    expect(theme).toContain('parent="Theme.SplashScreen"');
    expect(theme).toContain('<item name="postSplashScreenTheme">@style/NitroUITheme</item>');
    expect(read("android/app/src/main/res/values-night/flyck_splash.xml")).toContain(">#000000<");
    expect(read("android/app/src/main/AndroidManifest.xml")).toContain('android:theme="@style/Theme.Flyck.Splash"');
    expect(existsSync(join(root, "ios/App/intro.mp4"))).toBe(true);
    expect(existsSync(join(root, "android/app/src/main/res/raw/intro.mp4"))).toBe(true);
  });

  test("a second run changes nothing", () => {
    expect(run().length).toBeGreaterThan(0);
    const manifest = read("android/app/src/main/AndroidManifest.xml");
    expect(run()).toEqual([]);
    expect(read("android/app/src/main/AndroidManifest.xml")).toBe(manifest);
  });
});

test("a video intro without @flyck/splash builds the static splash, importing no video package", async () => {
  const options = JSON.parse(readFileSync(join(fixture, "app.json"), "utf8")).bundler.plugins[0][1];
  const plugins = flyck({ root, platform: "ios", mode: "production" }, options).filter(
    (plugin) => plugin.name === "flyck:splash",
  );
  const build = rolldown({
    input: "virtual:flyck/splash",
    cwd: root,
    plugins,
    external: [/\.png$/],
  });
  const { output } = await build.then((bundle) => bundle.generate({ format: "esm" }));
  expect(output[0].code).not.toContain("@flyck/splash");
  expect(output[0].code).toContain("intro.mp4");
});

describe("splash cleanup", () => {
  test("changing the image's extension removes the assets the earlier run wrote", () => {
    runSplash(root, readSplashOptions(root));
    copyFileSync(join(root, "assets/logo.png"), join(root, "assets/logo.jpg"));
    const app = read("app.json").replace('"image": "assets/logo.png"', '"image": "assets/logo.jpg"');
    writeFileSync(join(root, "app.json"), app);
    runSplash(root, readSplashOptions(root));
    const drawable = "android/app/src/main/res/drawable/flyck_splash_image";
    expect(existsSync(join(root, `${drawable}.jpg`))).toBe(true);
    expect(existsSync(join(root, `${drawable}.png`))).toBe(false);
    const imageset = "ios/App/LaunchScreen.xcassets/LaunchScreenImage.imageset";
    expect(existsSync(join(root, `${imageset}/LaunchScreenImage.jpg`))).toBe(true);
    expect(existsSync(join(root, `${imageset}/LaunchScreenImage.png`))).toBe(false);
    expect(existsSync(join(root, `${imageset}/LaunchScreenImage-dark.png`))).toBe(true);
    expect(runSplash(root, readSplashOptions(root))).toEqual([]);
  });
});
