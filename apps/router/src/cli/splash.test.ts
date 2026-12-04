import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rolldown } from "rolldown";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import nitroRouter from "../plugin/index";
import { applySplash, planSplash, readSplashOptions } from "./splash";

const fixture = join(import.meta.dirname, "__fixtures__/app");
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-splash-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const run = () => applySplash(planSplash(root, readSplashOptions(root)));

describe("nitro-router splash", () => {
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
    const theme = read("android/app/src/main/res/values/nitro_router_splash.xml");
    expect(theme).toContain('parent="Theme.SplashScreen"');
    expect(theme).toContain('<item name="postSplashScreenTheme">@style/NitroUITheme</item>');
    expect(read("android/app/src/main/res/values-night/nitro_router_splash.xml")).toContain(">#000000<");
    expect(read("android/app/src/main/AndroidManifest.xml")).toContain(
      'android:theme="@style/Theme.NitroRouter.Splash"',
    );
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

test("a video intro without @nitro-router/splash installed fails naming the package", async () => {
  const options = JSON.parse(readFileSync(join(fixture, "app.json"), "utf8")).bundler.plugins[0][1];
  const plugins = nitroRouter({ root, platform: "ios", mode: "production" }, options).filter(
    (plugin) => plugin.name === "nitro-router:splash",
  );
  const build = rolldown({
    input: "virtual:nitro-router/splash",
    cwd: root,
    plugins,
    external: [/\.png$/],
  });
  await expect(build.then((bundle) => bundle.generate({ format: "esm" }))).rejects.toThrow(/@nitro-router\/splash/);
});
