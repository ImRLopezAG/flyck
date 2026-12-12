import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "..");
const kotlinDir = join(root, "android/src/main/java/com/margelo/nitro/flyck_video");
const specDir = join(root, "nitrogen/generated/android/kotlin/com/margelo/nitro/flyck_video");
const read = (path: string) => readFileSync(path, "utf8");

describe("video native sources", () => {
  it("give every Kotlin hybrid with a generated constructor a companion implementing Spec.Companion", () => {
    const kotlin = readdirSync(kotlinDir)
      .filter((file) => file.endsWith(".kt"))
      .map((file) => read(join(kotlinDir, file)))
      .join("\n");
    const broken = readdirSync(specDir)
      .filter((file) => /^Hybrid\w+Spec\.kt$/.test(file) && read(join(specDir, file)).includes("fun constructor()"))
      .map((file) => file.replace("Spec.kt", ""))
      .filter((name) => !kotlin.includes(`companion object : ${name}Spec.Companion`));
    expect(broken).toEqual([]);
  });

  it("release the player when the view leaves the window", () => {
    expect(read(join(kotlinDir, "HybridFlyckVideoView.kt"))).toMatch(
      /onDetachedFromWindow[\s\S]*onAttached\?\.invoke\(false\)/,
    );
    expect(read(join(root, "ios/HybridFlyckVideoView.swift"))).toMatch(/didMoveToWindow[\s\S]*onWindowChange/);
  });
});
