import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";

const read = (path: string) => readFileSync(join(import.meta.dirname, path), "utf8");

// One Debug runtime check, flyck's, serves both silent pushes and these background tasks.
test("asks flyck's Debug runtime check instead of keeping a copy", () => {
  const tasks = read("../ios/HybridBackgroundTasks.swift");
  expect(tasks).not.toMatch(/static var isDebugWithoutRuntime/);
  expect(tasks).toContain("FlyckAppDelegate.isDebugWithoutRuntime");
  expect(existsSync(join(import.meta.dirname, "../../flyck/ios/BackgroundRuntime.swift"))).toBe(false);
});

test("lists its app delegate subscribers in its own module", () => {
  const module = JSON.parse(read("../flyck-module.json")) as {
    ios: { module: string; appDelegateSubscribers: string[] };
  };
  const sources = ["BackgroundTasksAppDelegateSubscriber", "TransfersAppDelegateSubscriber"].map((name) =>
    read(`../ios/Subscribers/${name}.swift`),
  );
  expect(module.ios.module).toBe("FlyckTasks");
  for (const [index, name] of module.ios.appDelegateSubscribers.entries()) {
    expect(sources[index]).toContain(`public final class ${name}: FlyckAppDelegateSubscriber`);
  }
});
