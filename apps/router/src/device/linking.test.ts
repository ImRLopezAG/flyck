import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

// An app links a helper's native code only by depending on its package, which nitro-ui finds
// through the app's own dependencies. These checks keep every helper standalone.
const devices = join(import.meta.dirname, "../../../../packages/device");
const helpers = readdirSync(devices, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== "node_modules")
  .map((entry) => entry.name);

const json = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Record<string, any>;

describe("device helper packages", () => {
  it("has one package for each helper", () => {
    expect(helpers.sort()).toEqual(["clipboard", "haptics", "image-picker", "review"]);
  });

  it("is a bare Nitro module with its own name, namespace and Android library", () => {
    const configs = helpers.map((name) => json(join(devices, name, "nitro.json")));
    for (const config of configs) expect(config.environment).toBe("bare");
    for (const key of [
      (c: any) => c.apple.moduleName,
      (c: any) => c.cxxNamespace.join("::"),
      (c: any) => c.android.cxxLibName,
    ]) {
      const values = configs.map(key);
      expect(new Set(values).size).toBe(values.length);
    }
  });

  it("depends on no other helper, and nitro-router depends on none", () => {
    const own = helpers.map((name) => json(join(devices, name, "package.json")).name as string);
    for (const name of helpers) {
      const manifest = json(join(devices, name, "package.json"));
      const dependencies = Object.keys({
        ...manifest.dependencies,
        ...manifest.peerDependencies,
        ...manifest.optionalDependencies,
      });
      expect(dependencies.filter((dependency) => own.includes(dependency))).toEqual([]);
    }
    const router = json(join(import.meta.dirname, "../../package.json"));
    const routerDependencies = Object.keys({
      ...router.dependencies,
      ...router.peerDependencies,
      ...router.optionalDependencies,
    });
    expect(routerDependencies.filter((dependency) => own.includes(dependency))).toEqual([]);
  });

  it("keeps a helper's Android dependencies in its own package", () => {
    const review = readFileSync(join(devices, "review/android/build.gradle"), "utf8");
    expect(review).toContain("play:review");
    for (const name of helpers.filter((each) => each !== "review")) {
      let gradle = "";
      try {
        gradle = readFileSync(join(devices, name, "android/build.gradle"), "utf8");
      } catch {}
      expect(gradle).not.toContain("play:review");
    }
  });
});
