import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "..");
const kotlinDir = join(root, "android/src/main/java/com/margelo/nitro/flyck_image");
const specDir = join(root, "nitrogen/generated/android/kotlin/com/margelo/nitro/flyck_image");
const read = (path: string) => readFileSync(path, "utf8");

describe("image native sources", () => {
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

  it("keep cached files in the caches directory, keyed by a hash of the cache key", () => {
    const swift = read(join(root, "ios/HybridImageCache.swift"));
    const kotlin = read(join(kotlinDir, "HybridImageCache.kt"));
    expect(swift).toMatch(
      /urls\(for: \.cachesDirectory[^\n]*\n\s*return caches\.appendingPathComponent\("flyck-image"/,
    );
    expect(swift).toMatch(/SHA256\.hash/);
    expect(kotlin).toMatch(/File\(AndroidHost\.context\.cacheDir, "flyck-image"\)/);
    expect(kotlin).toMatch(/MessageDigest\.getInstance\("SHA-256"\)/);
  });

  it("initialize and clean the temporary directory on a background queue", () => {
    const swift = read(join(root, "ios/HybridImageCache.swift"));
    const kotlin = read(join(kotlinDir, "HybridImageCache.kt"));
    expect(swift).toMatch(/return \.async\(\.utility\) \{[^}]*let destination = [^\n]*temporaryFolder/);
    expect(kotlin).toMatch(/withContext\(Dispatchers\.IO\) \{[^}]*val destination = [^\n]*temporaryFolder/);
  });

  it("keep temporary downloads inside the cache folder, so clearing it removes them", () => {
    expect(read(join(root, "ios/HybridImageCache.swift"))).toMatch(
      /folder\.appendingPathComponent\("tmp"[\s\S]*temporaryFolder\.appendingPathComponent\(UUID/,
    );
    expect(read(join(kotlinDir, "HybridImageCache.kt"))).toMatch(
      /File\(folder, "tmp"\)[\s\S]*File\(temporaryFolder, UUID/,
    );
  });
});
