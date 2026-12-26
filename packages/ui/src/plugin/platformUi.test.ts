import { readFileSync } from "node:fs";
import { join } from "node:path";
import { rolldown } from "rolldown";
import { describe, expect, test } from "vite-plus/test";
import { platformImportGuard } from "./platformImportGuard";
import { stripPlatformProps } from "./stripPlatformProps";

const fixtures = join(import.meta.dirname, "__fixtures__/app/src");

/** Bundles one fixture for a platform the way the app bundler does, with `Platform.OS` inlined. */
async function bundle(file: string, platform: "ios" | "android") {
  const build = await rolldown({
    input: join(fixtures, file),
    cwd: fixtures,
    plugins: [stripPlatformProps(platform), platformImportGuard(fixtures, platform)],
    external: [/^@flyck\/ui/, /^react/],
    platform: "neutral",
    transform: { define: { "Platform.OS": JSON.stringify(platform) } },
  });
  const { output } = await build.generate({ format: "esm" });
  return output[0].code;
}

describe("platform props", () => {
  test("an Android build drops the ios prop object and keeps the android one", async () => {
    const code = await bundle("props.tsx", "android");
    expect(code).not.toContain("ios-only-role");
    expect(code).toContain("android-only-ripple");
  });

  test("an iOS build drops the android prop object and keeps the ios one", async () => {
    const code = await bundle("props.tsx", "ios");
    expect(code).not.toContain("android-only-ripple");
    expect(code).toContain("ios-only-role");
  });
});

describe("platform-only imports", () => {
  test("an unguarded @flyck/ui/ios import fails the Android build and names the file", async () => {
    await expect(bundle("leaked.tsx", "android")).rejects.toThrow(/leaked\.tsx.*flyck\/ui\/ios/s);
  });

  test("the same import behind Platform.OS === 'ios' builds for Android without the import", async () => {
    const code = await bundle("guarded.tsx", "android");
    expect(code).not.toContain("@flyck/ui/ios");
    expect(code).not.toContain("GlassBadge");
  });

  test("the import stays in the iOS build", async () => {
    expect(await bundle("leaked.tsx", "ios")).toContain("@flyck/ui/ios");
  });

  test("every @flyck/ui/ios component fails an Android build that uses it outside Platform.OS", async () => {
    const barrel = readFileSync(join(import.meta.dirname, "../ios/index.ts"), "utf8");
    const components = [...barrel.matchAll(/^\s+([A-Z]\w+),$/gm)].map((match) => match[1]);
    expect(components).toEqual(["ColorPicker", "ControlGroup", "DisclosureGroup", "Gauge", "Overlay", "Popover"]);
    const fixture = readFileSync(join(fixtures, "iosSet.tsx"), "utf8");
    for (const name of components) expect(fixture).toContain(name);
    await expect(bundle("iosSetLeaked.tsx", "android")).rejects.toThrow(/iosSetLeaked\.tsx.*flyck\/ui\/ios/s);
  });

  test("all of them behind Platform.OS === 'ios' build for Android without the import", async () => {
    const code = await bundle("iosSet.tsx", "android");
    expect(code).not.toContain("@flyck/ui/ios");
    expect(code).not.toMatch(/ColorPicker|ControlGroup|DisclosureGroup|Gauge|Overlay|Popover/);
    expect(await bundle("iosSet.tsx", "ios")).toContain("@flyck/ui/ios");
  });
  test("every @flyck/ui/android component fails an iOS build that uses it outside Platform.OS", async () => {
    const barrel = readFileSync(join(import.meta.dirname, "../android/index.ts"), "utf8");
    const components = [...barrel.matchAll(/^\s+([A-Z]\w+),$/gm)].map((match) => match[1]);
    expect(components).toEqual([
      "Badge",
      "BadgedBox",
      "Card",
      "Carousel",
      "Checkbox",
      "Chip",
      "FloatingActionButton",
      "MaterialTheme",
      "RadioButton",
      "Snackbar",
      "SplitButtonLayout",
      "Surface",
      "ToggleButton",
      "Tooltip",
    ]);
    const fixture = readFileSync(join(fixtures, "androidSet.tsx"), "utf8");
    for (const name of components) expect(fixture).toContain(name);
    await expect(bundle("androidSetLeaked.tsx", "ios")).rejects.toThrow(/androidSetLeaked\.tsx.*flyck\/ui\/android/s);
  });

  test("all of them behind Platform.OS === 'android' build for iOS without the import", async () => {
    const code = await bundle("androidSet.tsx", "ios");
    expect(code).not.toContain("@flyck/ui/android");
    expect(code).not.toMatch(
      /Badge|Card|Carousel|Checkbox|Chip|FloatingActionButton|MaterialTheme|Snackbar|Surface|Tooltip/,
    );
    expect(await bundle("androidSet.tsx", "android")).toContain("@flyck/ui/android");
  });
});

test("local component bindings retain their platform props while imports are stripped", async () => {
  const source = `
    import { Button } from "@flyck/ui";
    export const imported = <Button android={{ marker: "strip-import" }} />;
    export function parameter(Button) { return <Button android={{ marker: "keep-parameter" }} />; }
    export function block() { const Button = appButton; return <Button android={{ marker: "keep-block" }} />; }
    export function caught() { try { appCall(); } catch (Button) { return <Button android={{ marker: "keep-catch" }} />; } }
  `;
  const build = await rolldown({
    input: "virtual.tsx",
    plugins: [{ name: "source", resolveId: () => "virtual.tsx", load: () => source }, stripPlatformProps("ios")],
    external: [/^@flyck\/ui/, /^react/],
    platform: "neutral",
  });
  const { output } = await build.generate({ format: "esm" });
  const code = output[0].code;
  expect(code).not.toContain("strip-import");
  expect(code).toContain("keep-parameter");
  expect(code).toContain("keep-block");
  expect(code).toContain("keep-catch");
});
