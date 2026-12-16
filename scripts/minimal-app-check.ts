import { guardBuild } from "./workspace";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readTarball, repoRoot, run, verifyManifest, type PackedPackage } from "./pack-all";

const banned = [
  "@sentry/core",
  "drizzle-orm",
  "@tanstack/db",
  "use-intl",
  "gettext-parser",
  "@oslojs/crypto",
  "@tanstack/react-form",
];
export const basePackages: ReadonlySet<string> = new Set(["flyck", "@flyck/ui", "@flyck/style"]);

export function assertMinimalLockfile(lock: string) {
  for (const name of banned) {
    if (lock.includes(name)) throw new Error(`Minimal app installed feature dependency ${name}.`);
  }
  if (/patches\/|patchedDependencies/.test(lock)) throw new Error("Minimal app installed a patch.");
}

function checkNativeModules(app: string) {
  const modules: string[] = [];
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const path = join(directory, entry.name);
      if (entry.name.startsWith("@")) visit(path);
      else if (existsSync(join(path, "nitro.json"))) {
        const manifest = JSON.parse(readFileSync(join(path, "package.json"), "utf8")) as { name: string };
        modules.push(manifest.name);
        if (manifest.name.startsWith("@flyck/") && !basePackages.has(manifest.name)) {
          throw new Error(`Minimal app links feature native module ${manifest.name}.`);
        }
      }
    }
  };
  visit(join(app, "node_modules"));
  console.log(`Minimal app native modules: ${modules.sort().join(", ")}`);
}

/** Scaffolds `app` from the packed starter, with the packed `include` packages as overrides. */
export function createStarterApp(
  packages: PackedPackage[],
  root: string,
  app: string,
  include: ReadonlySet<string>,
  extra: Record<string, string> = {},
) {
  const starter = packages.find(({ name }) => name === "create-flyck");
  if (!starter) throw new Error("Pack create-flyck before running the app checks.");
  run("tar", ["-xzf", starter.tarball, "-C", root], root);
  const overrides = Object.fromEntries(
    packages.filter(({ name }) => include.has(name)).map(({ name, tarball }) => [name, `file:${tarball}`]),
  );
  run(
    "node",
    [
      join(root, "package/dist/cli.js"),
      app,
      "--no-install",
      ...Object.entries(overrides)
        .filter(([name]) => basePackages.has(name))
        .flatMap(([name, spec]) => ["--spec", `${name}=${spec}`]),
    ],
    root,
  );
  const manifestPath = join(app, "package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  manifest.overrides = overrides;
  for (const [name, spec] of Object.entries({ ...extra, ...overrides })) {
    if (!basePackages.has(name)) manifest.dependencies[name] = spec;
  }
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
}

/** Runs outside the workspace, so neither hoisting nor the demo's patches can mask a missing dependency. */
export function minimalAppCheck(
  options: { packs?: string; platforms?: string[]; device?: string; lock?: string; bundleOnly?: boolean } = {},
) {
  const packs = options.packs ?? join(repoRoot, "dist/packs");
  const packages = JSON.parse(readFileSync(join(packs, "manifest.json"), "utf8")) as PackedPackage[];
  const versions = new Map(packages.map(({ name, version }) => [name, version]));
  for (const { tarball } of packages) verifyManifest(readTarball(tarball).manifest, versions);
  const root = mkdtempSync(join(tmpdir(), "flyck-minimal-"));
  const app = join(root, "MinimalApp");
  try {
    createStarterApp(packages, root, app, basePackages);
    // flyck/plugin serves the bundle entry from src/router.ts, so the starter has no index.tsx.
    if (existsSync(join(app, "src/index.tsx"))) throw new Error("The starter must have no src/index.tsx.");
    run("bun", ["install"], app);
    assertMinimalLockfile(readFileSync(join(app, "bun.lock"), "utf8"));
    if (existsSync(join(app, "patches"))) throw new Error("Minimal app must have no patches directory.");
    checkNativeModules(app);
    run("bunx", ["flyck", "setup"], app);
    for (const platform of options.platforms ?? ["ios", "android"]) {
      if (platform !== "ios" && platform !== "android") throw new Error(`Unknown platform ${platform}.`);
      const output = join(root, `out/${platform}.js`);
      run("bunx", ["nitro-ui", "bundle", "--platform", platform, "--output", output], app);
      // The starter's first route, reached only through the entry flyck serves and its router.
      if (!readFileSync(output, "utf8").includes("to get started."))
        throw new Error(`The ${platform} bundle has no routes: the entry did not load src/router.ts.`);
      console.log(`Minimal app ${platform}: bundled from src/router.ts with no src/index.tsx.`);
    }
    if (options.bundleOnly) return;
    run("bunx", ["nitro-ui", "prepare"], app);
    assertMinimalLockfile(readFileSync(join(app, "bun.lock"), "utf8"));
    for (const platform of options.platforms ?? ["ios", "android"]) {
      const args = ["nitro-ui", platform, "--build-only"];
      if (platform === "ios" && options.device) args.push("--device", options.device);
      if (options.lock) run(options.lock, ["bunx", ...args], app);
      else run("bunx", args, app);
      console.log(`Minimal app ${platform}: build-only passed on stock Nitro UI.`);
    }
    console.log("Minimal app: no feature dependencies, patches or feature native modules.");
  } finally {
    // Includes .nitro, Xcode derived data and Gradle output, even when a build fails.
    rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv.includes("--bundle-only")) guardBuild();
  const value = (name: string) => {
    const index = process.argv.indexOf(name);
    if (index === -1) return undefined;
    const result = process.argv[index + 1];
    if (!result || result.startsWith("--")) throw new Error(`${name} needs a value.`);
    return result;
  };
  minimalAppCheck({
    packs: value("--packs") ?? join(repoRoot, "dist/packs"),
    platforms: (value("--platform") ?? "ios,android").split(","),
    ...(value("--device") ? { device: value("--device")! } : {}),
    ...(value("--lock") ? { lock: value("--lock")! } : {}),
    bundleOnly: process.argv.includes("--bundle-only"),
  });
}
