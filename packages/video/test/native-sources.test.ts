import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "..");
const kotlinDir = join(root, "android/src/main/java/com/margelo/nitro/flyck_video");
const specDir = join(root, "nitrogen/generated/android/kotlin/com/margelo/nitro/flyck_video");
const read = (path: string) => readFileSync(path, "utf8");

describe("video native sources", () => {
  it("rebinds PiP and playback lifecycle to the current activity after recreation", () => {
    const video = read(join(kotlinDir, "HybridFlyckVideoView.kt"));
    expect(video).toContain("AndroidHost.register(this)");
    expect(video).toMatch(/override fun onActivityAttached[\s\S]*activity.lifecycle.addObserver/);
    expect(video).toMatch(/override fun onActivityDetached[\s\S]*removeObserver[\s\S]*activity = null/);
    expect(video).toContain("val host = activity ?: return false");
  });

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
});
