import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../..");
const kotlinDir = join(root, "android/src/main/java/com/margelo/nitro/nitrorouter");
const specDir = join(root, "nitrogen/generated/android/kotlin/com/margelo/nitro/nitrorouter");
const read = (path: string) => readFileSync(path, "utf8");
const kotlinFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? kotlinFiles(join(dir, entry.name)) : entry.name.endsWith(".kt") ? [join(dir, entry.name)] : [],
  );

describe("router native sources", () => {
  it("give every Kotlin hybrid with a generated constructor a companion implementing Spec.Companion", () => {
    const kotlin = kotlinFiles(kotlinDir).map(read).join("\n");
    const broken = readdirSync(specDir)
      .filter((file) => /^Hybrid\w+Spec\.kt$/.test(file) && read(join(specDir, file)).includes("fun constructor()"))
      .map((file) => file.replace("Spec.kt", ""))
      .filter((name) => !kotlin.includes(`companion object : ${name}Spec.Companion`));
    expect(broken).toEqual([]);
  });

  it("deliver iOS network changes through the runtime dispatcher, not callSync", () => {
    const source = read(join(root, "ios/HybridNetworkMonitor.swift"));
    expect(source).not.toContain("callSync");
    expect(source).toContain("listener.callAndForget(info)");
  });

  it("start Android network monitoring from the headless app context and seed it from the active network", () => {
    const source = read(join(kotlinDir, "HybridNetworkMonitor.kt"));
    expect(source).not.toContain("AndroidHost.context");
    expect(source).toContain("AppContext.value");
    expect(source).toContain("manager.activeNetwork");
    // `started` flips only after the callback registered, so a failed start is retried.
    const start = source.slice(source.indexOf("fun start()"), source.indexOf("fun state()"));
    expect(start.indexOf("started = true")).toBeGreaterThan(start.indexOf("registerDefaultNetworkCallback"));
  });
});
