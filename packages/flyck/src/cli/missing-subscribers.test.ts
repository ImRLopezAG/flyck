import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "../..");
const swiftc = spawnSync("xcrun", ["--find", "swiftc"], { encoding: "utf8" });

// Without the generated list the biometric background cover never runs, so start-up must stop.
it.skipIf(swiftc.status !== 0)(
  "an iOS app without the generated subscriber list stops at launch, naming flyck setup",
  () => {
    const folder = mkdtempSync(join(tmpdir(), "flyck-missing-subscribers-"));
    try {
      const main = join(folder, "main.swift");
      writeFileSync(main, 'FlyckSubscriberRegistry.launch(nil)\nprint("launched")\n');
      const binary = join(folder, "app");
      const built = spawnSync(
        "xcrun",
        ["swiftc", "-O", join(root, "ios/Subscribers/FlyckAppDelegateSubscriber.swift"), main, "-o", binary],
        { encoding: "utf8" },
      );
      expect(built.status, built.stderr).toBe(0);
      const run = spawnSync(binary, { encoding: "utf8" });
      expect(run.stdout).not.toContain("launched");
      expect(run.status).not.toBe(0);
      expect(`${run.stderr}${run.stdout}`).toMatch(/FlyckSubscribers.*flyck setup/);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  },
  120_000,
);

it("an Android app without the generated subscriber list fails start-up in every build type", () => {
  const source = readFileSync(
    join(root, "android/src/main/java/com/margelo/nitro/flyck/FlyckActivityListener.kt"),
    "utf8",
  );
  const registry = source.slice(source.indexOf("object FlyckSubscriberRegistry"));
  expect(registry).not.toContain("emptyList()");
  expect(registry).toMatch(/throw IllegalStateException\([^)]*flyck setup/s);
});
