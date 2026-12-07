import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";

const read = (path: string) => readFileSync(join(import.meta.dirname, path), "utf8");

/** The body of `static var isDebugWithoutRuntime`, from its signature to its closing brace. */
function debugCheck(source: string): string {
  const body = source.match(/^ {2}static var isDebugWithoutRuntime: Bool \{\n[\s\S]*?^ {2}\}$/m);
  if (body === null) throw new Error("no static var isDebugWithoutRuntime found");
  return body[0];
}

// flyck's silent pushes and these background tasks each ask it; neither Swift module reaches the other's.
test("the tasks' Debug runtime check stays the same as flyck's", () => {
  const tasks = debugCheck(read("../ios/HybridBackgroundTasks.swift"));
  const flyck = debugCheck(read("../../flyck/ios/BackgroundRuntime.swift"));
  expect(tasks).toBe(flyck);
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
