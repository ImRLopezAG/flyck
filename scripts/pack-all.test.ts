import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vite-plus/test";
import {
  absolutePathIn,
  packAll,
  run,
  readTarball,
  rewriteManifest,
  verifyManifest,
  verifyPaths,
  workspacePackages,
} from "./pack-all";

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

test("finds packages matched by a wildcard in any path segment, and still leaves out excluded folders", () => {
  const root = mkdtempSync(join(tmpdir(), "flyck-pack-test-"));
  roots.push(root);
  const write = (path: string, value: unknown) => {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify(value));
  };
  write("package.json", {
    private: true,
    workspaces: [
      "packages/*",
      "packages/examples/*",
      "packages/examples/*/Modules/*",
      "!packages/examples/bench-a",
      "!packages/examples/bench-b",
    ],
  });
  write("packages/core/package.json", { name: "core" });
  write("packages/examples/app/package.json", { name: "app" });
  write("packages/examples/app/Modules/native-thing/package.json", { name: "native-thing" });
  write("packages/examples/bench-a/package.json", { name: "bench-a" });
  write("packages/examples/bench-b/package.json", { name: "bench-b" });
  expect(
    workspacePackages(root)
      .map(({ manifest }) => manifest.name)
      .sort(),
  ).toEqual(["app", "core", "native-thing"]);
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
  expect(result.paths.some((path) => path.endsWith("/"))).toBe(false);
  expect(readFileSync(join(root, "packages/flyck/package.json"), "utf8")).toBe(before);
  write("packages/flyck/package.json", {
    ...JSON.parse(before),
    exports: { ".": { types: "./dist/index.d.ts", import: "./dist/index.js" } },
  });
  expect(() => packAll(root, join(root, "missing-build"))).toThrow(/build/i);
}, 30000);

test("rejects stray files in a tarball: env files, local state, tests, maps, git and node_modules", () => {
  const rejected = [
    "package/.env",
    "package/.env.local",
    "package/.env.production",
    "package/dist/.env.staging",
    "package/.flyck/devtools-token",
    "package/.flyck/devtools-url",
    "package/dist/foo.test.js",
    "package/dist/foo.test.d.ts",
    "package/src/__tests__/foo.js",
    "package/__fixtures__/data.json",
    "package/test/helper.js",
    "package/tests/helper.js",
    "package/dist/index.js.map",
    "package/dist/index.d.ts.map",
    "package/.git/config",
    "package/node_modules/x/index.js",
  ];
  for (const path of rejected) expect(() => verifyPaths([path]), path).toThrow(/Packed/);
  for (const path of ["package/.env.example", "package/dist/index.js", "package/src/contest.ts", "package/latest/a.js"])
    expect(() => verifyPaths([path]), path).not.toThrow();
});

test("rejects non-registry dependency protocols in every installable field", () => {
  const ranges = [
    "file:../x",
    "link:../x",
    "portal:../x",
    "workspace:*",
    "git+https://example.com/x.git",
    "git://example.com/x.git",
    "git+ssh://git@example.com/x.git",
    "github:someone/x",
    "someone/x",
    "http://example.com/x.tgz",
    "https://example.com/x.tgz",
  ];
  for (const field of ["dependencies", "peerDependencies", "optionalDependencies"] as const)
    for (const range of ranges)
      expect(
        () => verifyManifest({ name: "x", version: "1", [field]: { dep: range } }, versions),
        `${field} ${range}`,
      ).toThrow(/forbidden range/);
  expect(() =>
    verifyManifest({ name: "x", version: "1", dependencies: { a: "^1.2.3", b: "npm:a@1.0.0", c: "*" } }, versions),
  ).not.toThrow();
});

test("detects local absolute paths in text content", () => {
  for (const text of ["/Users/someone/dev/x", "at /home/runner/work/x", "C:\\Users\\someone\\x"])
    expect(absolutePathIn(text), text).toBeDefined();
  expect(absolutePathIn("see /usr/lib and ./Users/readme")).toBeUndefined();
});

test("refuses to pack a tarball carrying stray files or a local absolute path", () => {
  const root = mkdtempSync(join(tmpdir(), "flyck-pack-stray-"));
  roots.push(root);
  const build = (files: Record<string, string>) => {
    const stage = join(root, `s${Math.random()}`);
    mkdirSync(join(stage, "package"), { recursive: true });
    writeFileSync(join(stage, "package/package.json"), JSON.stringify({ name: "x", version: "1" }));
    for (const [path, body] of Object.entries(files)) {
      mkdirSync(join(stage, "package", path, ".."), { recursive: true });
      writeFileSync(join(stage, "package", path), body);
    }
    const tarball = `${stage}.tgz`;
    run("tar", ["-czf", tarball, "-C", stage, "package"], root, true);
    return tarball;
  };
  expect(() => readTarball(build({ "index.js": "export {};\n" }))).not.toThrow();
  expect(() => readTarball(build({ ".env": "SECRET=1\n" }))).toThrow(/environment file/);
  expect(() => readTarball(build({ "index.js": "const p = '/Users/someone/dev';\n" }))).toThrow(/absolute path/);
});
