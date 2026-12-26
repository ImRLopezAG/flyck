import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface Manifest {
  name: string;
  version: string;
  private?: boolean;
  workspaces?: string[];
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  patchedDependencies?: unknown;
  [key: string]: unknown;
}
export interface PackedPackage {
  name: string;
  version: string;
  tarball: string;
}
const dependencyFields = ["dependencies", "peerDependencies", "optionalDependencies"] as const;
export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function run(command: string, args: string[], cwd: string, quiet = false): string {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", stdio: quiet ? "pipe" : "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`${command} ${args.join(" ")} failed (${result.status}).\n${result.stderr ?? ""}`);
  return result.stdout ?? "";
}

export function workspacePackages(root: string): { directory: string; manifest: Manifest }[] {
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as Manifest;
  const patterns = manifest.workspaces ?? [];
  // "!path" leaves one directory out, such as the React Native benchmark app with its own npm install.
  const excluded = new Set(
    patterns.filter((pattern) => pattern.startsWith("!")).map((pattern) => join(root, pattern.slice(1))),
  );
  return patterns.flatMap((pattern) => {
    if (pattern.startsWith("!")) return [];
    const segments = pattern.split("/");
    if (segments.at(-1) !== "*" || segments.some((segment) => segment !== "*" && segment.includes("*")))
      throw new Error(`Unsupported workspace pattern: ${pattern}`);
    // A `*` segment stands for every folder at that level, such as `packages/examples/*/Modules/*`.
    let directories = [root];
    for (const segment of segments) {
      directories = directories.flatMap((parent) => {
        if (segment !== "*") return [join(parent, segment)];
        if (!existsSync(parent)) return [];
        return readdirSync(parent, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => join(parent, entry.name));
      });
    }
    return directories.flatMap((directory) => {
      const path = join(directory, "package.json");
      return !excluded.has(directory) && existsSync(path)
        ? [{ directory, manifest: JSON.parse(readFileSync(path, "utf8")) as Manifest }]
        : [];
    });
  });
}

export function rewriteManifest(source: Manifest, versions: ReadonlyMap<string, string>): Manifest {
  const manifest = structuredClone(source);
  // Development-only workspace tools are never part of the install contract.
  delete manifest.devDependencies;
  for (const field of dependencyFields) {
    for (const [name, range] of Object.entries(manifest[field] ?? {})) {
      if (!range.startsWith("workspace:")) continue;
      const version = versions.get(name);
      if (!version) throw new Error(`${manifest.name}: ${field}.${name} references an unpublished workspace.`);
      manifest[field]![name] = version;
    }
  }
  if (manifest.name === "flyck") {
    manifest.dependencies = {
      ...manifest.dependencies,
      "@flyck/ui": manifest.version,
      "@flyck/style": manifest.version,
    };
  }
  return manifest;
}

// Dependency specifiers that resolve outside the registry, or that only mean something inside this repo.
const forbiddenProtocols =
  /^(?:file:|link:|portal:|workspace:|git(?:\+[a-z]+)?:|github:|gitlab:|bitbucket:|gist:|https?:)/i;
const gitHostShorthand = /^[\w.-]+\/[\w.-]+(?:#.*)?$/;

export function forbiddenRangeReason(range: string): string | undefined {
  const trimmed = range.trim();
  if (trimmed.startsWith("npm:")) return undefined;
  if (forbiddenProtocols.test(trimmed) || gitHostShorthand.test(trimmed)) return `non-registry specifier ${range}`;
  return undefined;
}

export function verifyManifest(manifest: Manifest, versions: ReadonlyMap<string, string>) {
  if (
    "patchedDependencies" in manifest ||
    (manifest.pnpm as { patchedDependencies?: unknown } | undefined)?.patchedDependencies
  ) {
    throw new Error(`${manifest.name}: packed manifest contains patchedDependencies.`);
  }
  for (const field of dependencyFields) {
    for (const [name, range] of Object.entries(manifest[field] ?? {})) {
      if (range.includes("workspace:") || range.includes("patches/")) {
        throw new Error(`${manifest.name}: ${field}.${name} has forbidden range ${range}.`);
      }
      const expected = versions.get(name);
      if (expected && range !== expected)
        throw new Error(`${manifest.name}: ${field}.${name} must equal ${expected}, got ${range}.`);
      if ((name === "nitro-ui" || name.startsWith("nitro-ui-")) && !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(range)) {
        throw new Error(`${manifest.name}: ${name} must use stock Nitro UI from npm, got ${range}.`);
      }
      const reason = forbiddenRangeReason(range);
      if (reason) throw new Error(`${manifest.name}: ${field}.${name} has forbidden range (${reason}).`);
    }
  }
  if (manifest.name === "flyck") {
    for (const name of ["@flyck/ui", "@flyck/style"]) {
      if (manifest.dependencies?.[name] !== manifest.version)
        throw new Error(`flyck must install ${name}@${manifest.version}.`);
    }
  }
}

export function verifyPaths(paths: readonly string[]) {
  for (const path of paths) {
    if (/(^|\/)patches(\/|$)/.test(path)) throw new Error(`Packed patch path: ${path}`);
    if (path.startsWith("/") || path.split("/").includes("..")) throw new Error(`Unsafe packed path: ${path}`);
    const reason = excludedPathReason(path);
    if (reason) throw new Error(`Packed ${reason}: ${path}`);
  }
}

// No package deliberately ships source maps: the build emits none, so any map in a tarball is stray output.
export function excludedPathReason(path: string): string | undefined {
  const parts = path.replace(/^package\//, "").split("/");
  const name = parts[parts.length - 1] ?? "";
  if (parts.includes(".git")) return "git metadata";
  if (parts.includes("node_modules")) return "node_modules";
  if (parts.includes(".flyck")) return "local .flyck state";
  if (/^\.env(?:\..+)?$/.test(name) && name !== ".env.example") return "environment file";
  if (
    parts.some((part) => ["__tests__", "__fixtures__", "test", "tests"].includes(part)) ||
    /\.test\.[^/]+$/.test(name)
  )
    return "test file";
  if (name.endsWith(".map")) return "source map";
  return undefined;
}

const absolutePathPattern = /(?<![\w.])(?:\/Users\/|\/home\/[a-z_][\w.-]*\/|[A-Za-z]:\\Users\\)/;

export function absolutePathIn(text: string): string | undefined {
  return absolutePathPattern.exec(text)?.[0];
}

function verifyTextContents(tarball: string, paths: readonly string[]) {
  const dir = mkdtempSync(join(tmpdir(), "flyck-pack-scan-"));
  try {
    run("tar", ["-xzf", tarball, "-C", dir], dirname(tarball), true);
    for (const path of paths) {
      if (path.endsWith("/")) continue;
      const bytes = readFileSync(join(dir, path));
      if (bytes.includes(0)) continue;
      const hit = absolutePathIn(bytes.toString("utf8"));
      if (hit) throw new Error(`Packed local absolute path ${hit} in ${path}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function readTarball(tarball: string): { manifest: Manifest; paths: string[] } {
  const paths = run("tar", ["-tzf", tarball], dirname(tarball), true).trim().split("\n");
  verifyPaths(paths);
  verifyTextContents(tarball, paths);
  const manifest = JSON.parse(
    run("tar", ["-xOf", tarball, "package/package.json"], dirname(tarball), true),
  ) as Manifest;
  const checkTarget = (target: unknown) => {
    if (typeof target === "string") {
      if (target.startsWith("./") && !target.includes("*") && !paths.includes(`package/${target.slice(2)}`)) {
        throw new Error(`${manifest.name}: archive is missing ${target}. Build before packing.`);
      }
    } else if (target && typeof target === "object") {
      for (const value of Object.values(target)) checkTarget(value);
    }
  };
  checkTarget(manifest.exports);
  checkTarget(manifest.bin);
  // Templates and vendored manifests must obey the same stock-dependency policy.
  for (const path of paths.filter((path) => path.endsWith("/package.json") && path !== "package/package.json")) {
    const nested = JSON.parse(run("tar", ["-xOf", tarball, path], dirname(tarball), true)) as Manifest;
    verifyManifest(nested, new Map());
  }
  return { manifest, paths };
}

export function packAll(root = repoRoot, output = join(root, "dist", "packs")): PackedPackage[] {
  output = resolve(output);
  const packages = workspacePackages(root).filter(({ manifest }) => !manifest.private);
  const versions = new Map(packages.map(({ manifest }) => [manifest.name, manifest.version]));
  if (new Set(versions.values()).size !== 1) throw new Error("Publishable packages must share one version.");
  mkdirSync(output, { recursive: true });
  const scratch = mkdtempSync(join(tmpdir(), "flyck-pack-"));
  try {
    const packed = packages.map(({ directory, manifest }) => {
      const filename = `${manifest.name.replace(/^@/, "").replaceAll("/", "-")}-${manifest.version}.tgz`;
      const raw = join(scratch, filename);
      run("bun", ["pm", "pack", "--ignore-scripts", "--filename", raw, "--quiet"], directory, true);
      // Bun's rewrite of workspace peers can differ from its dependency rewrite. Use the
      // source manifest for all three fields, then verify the bytes consumers actually get.
      const stage = join(scratch, "stage");
      mkdirSync(stage);
      const { paths } = readTarball(raw);
      run("tar", ["-xzf", raw, "-C", stage], root, true);
      const rewritten = rewriteManifest(manifest, versions);
      verifyManifest(rewritten, versions);
      writeFileSync(join(stage, "package/package.json"), `${JSON.stringify(rewritten, null, 2)}\n`);
      const tarball = join(output, filename);
      // npm rejects directory entries such as "package/" even when dry-run succeeds.
      const files = paths.filter((path) => !path.endsWith("/"));
      run("tar", ["-czf", tarball, "-C", stage, ...files], root, true);
      const final = readTarball(tarball);
      verifyManifest(final.manifest, versions);
      rmSync(stage, { recursive: true });
      console.log(`${filename}: ranges, bundled controls and stock Nitro UI verified`);
      return { name: manifest.name, version: manifest.version, tarball };
    });
    writeFileSync(join(output, "manifest.json"), `${JSON.stringify(packed, null, 2)}\n`);
    return packed;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  packAll(repoRoot, process.argv[2] ?? join(repoRoot, "dist", "packs"));
}
