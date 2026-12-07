import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";
const root = join(import.meta.dirname, "..");
const kotlinDir = join(root, "android/src/main/java/com/margelo/nitro/flyck_notifications");
const read = (path: string) => readFileSync(path, "utf8");
it("hold and reactivate the process runtime for each Android silent push, releasing it when the push ends", () => {
  const source = read(join(kotlinDir, "SilentPushes.kt"));
  const receive = source.slice(source.indexOf("fun receive("));
  // A runtime paused by a finished Activity queues callbacks, so the push needs it active.
  expect(receive).toContain("PatchedNitroUi.retainRuntime()");
  expect(receive).toContain("PatchedNitroUi.activateRuntime()");
  expect(receive).toContain("PatchedNitroUi.releaseRuntime()");
});
it("run Android silent pushes only for data-only messages", () => {
  const source = read(join(kotlinDir, "FlyckPush.kt"));
  const silent = source.slice(source.indexOf("notifications-silent — begin"));
  expect(silent).toMatch(/if \(title == null && body == null\)\s+SilentPushes\.receive/);
});

it("iOS silent pushes use the shared runtime helper without depending on background tasks", () => {
  const source = read(join(root, "ios/SilentPushes.swift"));
  expect(source).toContain("FlyckAppDelegate.isDebugWithoutRuntime");
  expect(source).not.toContain("TaskDispatcher");
});
