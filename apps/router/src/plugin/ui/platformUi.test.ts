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
    external: [/^nitro-router\/ui/, /^react/],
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
  test("an unguarded nitro-router/ui/ios import fails the Android build and names the file", async () => {
    await expect(bundle("leaked.tsx", "android")).rejects.toThrow(/leaked\.tsx.*nitro-router\/ui\/ios/s);
  });

  test("the same import behind Platform.OS === 'ios' builds for Android without the import", async () => {
    const code = await bundle("guarded.tsx", "android");
    expect(code).not.toContain("nitro-router/ui/ios");
    expect(code).not.toContain("GlassBadge");
  });

  test("the import stays in the iOS build", async () => {
    expect(await bundle("leaked.tsx", "ios")).toContain("nitro-router/ui/ios");
  });
});
