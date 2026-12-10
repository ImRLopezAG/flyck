import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

// nitro-ui links a dependency's native code only when the package root has a nitro.json. The
// device package has none there: each API folder is its own module, linked only when the app lists
// it in app.json `modules`. These checks keep every module standalone.
const device = join(import.meta.dirname, "../../../../packages/device");
const modules = readdirSync(device, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(join(device, entry.name, "nitro.json")))
  .map((entry) => entry.name);

const json = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Record<string, any>;

describe("device modules", () => {
  it("links nothing from the package root", () => {
    expect(modules.length).toBeGreaterThan(0);
    expect(existsSync(join(device, "nitro.json"))).toBe(false);
  });

  it("is a bare Nitro module with its own name, namespace and Android library", () => {
    const configs = modules.map((name) => json(join(device, name, "nitro.json")));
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

  it("exports an entry per module, and flyck depends on none", () => {
    const exports = Object.keys(json(join(device, "package.json")).exports);
    for (const name of modules) expect(exports).toContain(`./${name}`);
    const router = json(join(import.meta.dirname, "../../package.json"));
    const routerDependencies = Object.keys({
      ...router.dependencies,
      ...router.peerDependencies,
      ...router.optionalDependencies,
    });
    expect(routerDependencies).not.toContain("@flyck/device");
  });

  it("keeps a module's Android dependencies in its own folder", () => {
    const review = readFileSync(join(device, "review/android/build.gradle"), "utf8");
    expect(review).toContain("play:review");
    for (const name of modules.filter((each) => each !== "review")) {
      let gradle = "";
      try {
        gradle = readFileSync(join(device, name, "android/build.gradle"), "utf8");
      } catch {}
      expect(gradle).not.toContain("play:review");
    }
  });
});
