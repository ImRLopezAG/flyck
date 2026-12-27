import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { repoRoot } from "./pack-all";

// Publishes the tarballs `pack:all` wrote, through npm trusted publishing (OIDC) in release.yml.
// No token is read or stored here: npm exchanges the workflow's OIDC identity for a short-lived
// publish credential and adds provenance on its own.

export interface PackedEntry {
  name: string;
  version: string;
  tarball: string;
}

/** The npm dist-tag for a version: the prerelease id (`alpha`, `beta`…) or `latest`. */
export function distTag(version: string): string {
  const match = /^\d+\.\d+\.\d+(?:-([0-9A-Za-z-]+)(?:\.[0-9A-Za-z-]+)*)?$/.exec(version);
  if (!match) throw new Error(`Not a release version: ${version}`);
  const id = match[1];
  if (id === undefined) return "latest";
  if (!/^[A-Za-z][A-Za-z-]*$/.test(id)) throw new Error(`Prerelease ${version} needs a named id such as alpha.`);
  // A prerelease must never become what `npm install <name>` resolves to.
  if (id === "latest") throw new Error(`Prerelease ${version} can't use the reserved id "latest".`);
  // npm refuses a dist-tag that is a valid semver range, and `x` or `X` alone means "any version".
  if (id === "x" || id === "X")
    throw new Error(`Prerelease ${version} can't use "${id}", which npm reads as a version range.`);
  return id;
}

/** The release tag must name the exact version every package shares. */
export function checkReleaseTag(tag: string | undefined, entries: PackedEntry[]): string {
  const versions = new Set(entries.map((entry) => entry.version));
  if (entries.length === 0 || versions.size !== 1) throw new Error("The packs must share one version.");
  const [version] = versions;
  if (tag !== `v${version}`) throw new Error(`Release tag ${tag ?? "(none)"} must be v${version}.`);
  return version!;
}

function published(name: string, version: string): boolean {
  try {
    const out = execFileSync("npm", ["view", `${name}@${version}`, "version"], { encoding: "utf8" }).trim();
    return out === version;
  } catch {
    return false;
  }
}

export function publishPacks(entries: PackedEntry[], tag: string | undefined, dryRun: boolean): void {
  const version = checkReleaseTag(tag, entries);
  const dist = distTag(version);
  for (const { name, tarball } of entries) {
    // A re-run after a partial failure skips what already went out; npm refuses a version twice.
    if (published(name, version)) {
      console.log(`${name}@${version} is already on npm, skipping.`);
      continue;
    }
    const args = ["publish", tarball, "--access", "public", "--tag", dist, "--ignore-scripts"];
    if (dryRun) args.push("--dry-run");
    execFileSync("npm", args, { stdio: "inherit" });
  }
  console.log(`${dryRun ? "Dry run: " : ""}${entries.length} packages at ${version} under the "${dist}" tag.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const manifest = join(repoRoot, "dist", "packs", "manifest.json");
  const entries = JSON.parse(readFileSync(manifest, "utf8")) as PackedEntry[];
  publishPacks(entries, process.env.GITHUB_REF_NAME, process.argv.includes("--dry-run"));
}
