import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "..");
const kotlinDir = join(root, "android/src/main/java/com/margelo/nitro/flyck_tasks");
const read = (path: string) => readFileSync(path, "utf8");

describe("background tasks' native sources", () => {
  it("replace an iOS download destination only after a 2xx response, atomically", () => {
    const source = read(join(root, "ios/HybridTransfers.swift"));
    const finish = source.slice(source.indexOf("didFinishDownloadingTo"), source.indexOf("didCompleteWithError"));
    expect(finish).not.toContain("removeItem");
    expect(finish.indexOf("(200..<300).contains(status)")).toBeGreaterThan(-1);
    expect(finish.indexOf("(200..<300).contains(status)")).toBeLessThan(finish.indexOf("Self.place("));
    expect(source).toContain("replaceItemAt(destination, withItemAt: location)");
  });

  it("keep the runtime running after the Activity finishes while finishInBackground work holds it", () => {
    const patch = read(join(root, "../../patches/nitro-ui-runtime@0.4.0.patch"));
    // A paused runtime queues timers and callbacks, so the work never ended and its job was lost.
    expect(patch).toContain("+    if (!NitroRuntimeHost.isRetained) runtime?.setActive(false)");
    expect(patch).toContain(
      "+    if (isChangingConfigurations || !NitroRuntimeHost.isRetained) session.runtime?.setActive(false)",
    );
    const source = read(join(kotlinDir, "HybridBackgroundTasks.kt"));
    const registry = source.slice(
      source.indexOf("internal object FinishRegistry"),
      source.indexOf("class FinishWorker"),
    );
    expect(registry.indexOf("PatchedNitroUi.retainRuntime()")).toBeGreaterThan(registry.indexOf("fun begin"));
    expect(registry.match(/PatchedNitroUi\.releaseRuntime\(\)/g)).toHaveLength(2);
  });
});
