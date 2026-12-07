import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vite-plus/test";
import { packAll, readTarball, rewriteManifest, verifyManifest, verifyPaths } from "./pack-all";

const roots: string[] = [];
const versions = new Map([
  ["flyck", "1.2.3-alpha.0"],
  ["@flyck/ui", "1.2.3-alpha.0"],
  ["@flyck/style", "1.2.3-alpha.0"],
]);
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })));

test("rewrites workspace ranges in all installable dependency fields and supplies the bundled controls", () => {
  const manifest = rewriteManifest(
    {
      name: "flyck",
      version: "1.2.3-alpha.0",
      dependencies: { "@flyck/ui": "workspace:^" },
      peerDependencies: { "@flyck/style": "workspace:~" },
      optionalDependencies: { "@flyck/ui": "workspace:*" },
      devDependencies: { privateTool: "workspace:*" },
    },
    versions,
  );
  expect(manifest.dependencies).toEqual({ "@flyck/ui": "1.2.3-alpha.0", "@flyck/style": "1.2.3-alpha.0" });
  expect(manifest.peerDependencies?.["@flyck/style"]).toBe("1.2.3-alpha.0");
  expect(manifest.optionalDependencies?.["@flyck/ui"]).toBe("1.2.3-alpha.0");
  expect(manifest.devDependencies).toBeUndefined();
  expect(() => verifyManifest(manifest, versions)).not.toThrow();
});

test("fails for unknown workspace dependencies and mismatched lockstep peers", () => {
  expect(() =>
    rewriteManifest({ name: "x", version: "1", dependencies: { missing: "workspace:*" } }, versions),
  ).toThrow(/missing/);
  expect(() =>
    verifyManifest({ name: "@flyck/ui", version: "1.2.3-alpha.0", peerDependencies: { flyck: "*" } }, versions),
  ).toThrow(/flyck/);
  expect(() =>
    verifyManifest({ name: "x", version: "1", optionalDependencies: { flyck: "workspace:*" } }, versions),
  ).toThrow(/workspace:/);
});

test("rejects patches and non-registry Nitro UI dependencies", () => {
  expect(() => verifyPaths(["package/patches/nitro.patch"])).toThrow(/patches/);
  expect(() => verifyManifest({ name: "x", version: "1", patchedDependencies: {} }, versions)).toThrow(
    /patchedDependencies/,
  );
  for (const range of ["github:someone/nitro-ui", "file:../nitro-ui", "npm:forked-nitro-ui@0.4.0"]) {
    expect(() =>
      verifyManifest({ name: "x", version: "1", dependencies: { "nitro-ui-core": range } }, versions),
    ).toThrow(/stock Nitro UI/);
  }
});

test("packs real tarballs, verifies their final manifests, and leaves workspace manifests untouched", () => {
  const root = mkdtempSync(join(tmpdir(), "flyck-pack-test-"));
  roots.push(root);
  const write = (path: string, value: unknown) => writeFileSync(join(root, path), JSON.stringify(value));
  write("package.json", { private: true, workspaces: ["packages/*"] });
  for (const [name, version] of versions) {
    const directory = `packages/${name.replace("@flyck/", "")}`;
    mkdirSync(join(root, directory), { recursive: true });
    write(`${directory}/package.json`, {
      name,
      version,
      files: ["index.js"],
      ...(name === "flyck" ? {} : { peerDependencies: { flyck: "workspace:*" } }),
    });
    writeFileSync(join(root, directory, "index.js"), "export {};\n");
  }
  const before = readFileSync(join(root, "packages/flyck/package.json"), "utf8");
  const packed = packAll(root, join(root, "out"));
  expect(packed).toHaveLength(3);
  const core = packed.find((item) => item.name === "flyck")!;
  const result = readTarball(core.tarball);
  expect(result.manifest.dependencies).toEqual({ "@flyck/ui": "1.2.3-alpha.0", "@flyck/style": "1.2.3-alpha.0" });
  expect(result.paths).toContain("package/index.js");
  expect(readFileSync(join(root, "packages/flyck/package.json"), "utf8")).toBe(before);
  write("packages/flyck/package.json", {
    ...JSON.parse(before),
    exports: { ".": { types: "./dist/index.d.ts", import: "./dist/index.js" } },
  });
  expect(() => packAll(root, join(root, "missing-build"))).toThrow(/build/i);
}, 30000);
