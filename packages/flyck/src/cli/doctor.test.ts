import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { doctorPackages } from "./doctor";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const json = (path: string, value: unknown) => writeFileSync(path, JSON.stringify(value));
function pkg(folder: string, name: string, version: string, dependencies: Record<string, string> = {}) {
  mkdirSync(folder, { recursive: true });
  json(join(folder, "package.json"), { name, version, dependencies });
}
function link(target: string, path: string) {
  mkdirSync(dirname(path), { recursive: true });
  symlinkSync(target, path, "dir");
}

/** An isolated store (`.pnpm` or `.bun`): each package sits beside its own dependencies, linked into the app. */
function isolated(store: ".pnpm" | ".bun", featureCore: "same" | "other") {
  const root = mkdtempSync(join(tmpdir(), "flyck-doctor-"));
  roots.push(root);
  const deps = {
    flyck: "1.0.0",
    "@flyck/ui": "1.0.0",
    "@flyck/style": "1.0.0",
    "@flyck/feature": "1.0.0",
  };
  json(join(root, "package.json"), { dependencies: deps });
  const modules = join(root, "node_modules");
  const entry = (name: string, version: string) =>
    join(modules, store, `${name.replace("/", "+")}@${version}`, "node_modules", name);
  const core = entry("flyck", "1.0.0");
  pkg(core, "flyck", "1.0.0");
  link(core, join(modules, "flyck"));
  for (const name of ["@flyck/ui", "@flyck/style"]) {
    pkg(entry(name, "1.0.0"), name, "1.0.0", { flyck: "1.0.0" });
    link(core, join(dirname(entry(name, "1.0.0")), "..", "flyck"));
    link(entry(name, "1.0.0"), join(modules, name));
  }
  const feature = entry("@flyck/feature", "1.0.0");
  pkg(feature, "@flyck/feature", "1.0.0", { flyck: "1.0.0" });
  link(feature, join(modules, "@flyck/feature"));
  const sibling = join(dirname(feature), "..", "flyck");
  if (featureCore === "same") link(core, sibling);
  else {
    // A second copy of the same version, as a peer-resolution split produces.
    const other = join(modules, store, "flyck@1.0.0_peer", "node_modules", "flyck");
    pkg(other, "flyck", "1.0.0");
    link(other, sibling);
  }
  return root;
}

describe("doctorPackages in isolated layouts", () => {
  for (const store of [".pnpm", ".bun"] as const) {
    it(`finds a second flyck that a ${store} dependency resolves beside itself`, () => {
      expect(doctorPackages(isolated(store, "other")).join("\n")).toContain("Multiple copies of flyck");
    });
    it(`accepts a single flyck shared through ${store}`, () => {
      expect(doctorPackages(isolated(store, "same"))).toEqual([]);
    });
  }
});

it("allows missing optional modules while still diagnosing missing required ones", () => {
  const root = isolated(".bun", "same");
  const dependencies = { flyck: "1.0.0", "@flyck/ui": "1.0.0", "@flyck/style": "1.0.0" };
  json(join(root, "package.json"), { dependencies, optionalDependencies: { "@flyck/camera": "1.0.0" } });
  expect(doctorPackages(root)).toEqual([]);
  json(join(root, "package.json"), { dependencies: { ...dependencies, "@flyck/camera": "1.0.0" } });
  expect(doctorPackages(root).join("\n")).toContain("@flyck/camera is declared but not installed");
});
