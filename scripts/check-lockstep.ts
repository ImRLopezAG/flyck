import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { lockstepDrift } from "../packages/flyck/src/cli/lockstep";
import { repoRoot, run, workspacePackages } from "./pack-all";

// Version only a disposable manifest workspace; the real packages and prerelease state stay intact.
const root = mkdtempSync(join(tmpdir(), "flyck-version-check-"));
try {
  const packages = workspacePackages(repoRoot);
  cpSync(join(repoRoot, ".changeset"), join(root, ".changeset"), { recursive: true });
  cpSync(join(repoRoot, "package.json"), join(root, "package.json"));
  for (const { directory } of packages) {
    const destination = join(root, relative(repoRoot, directory), "package.json");
    mkdirSync(dirname(destination), { recursive: true });
    cpSync(join(directory, "package.json"), destination);
  }
  writeFileSync(
    join(root, ".changeset/check-one-package.md"),
    '---\n"@flyck/ui": patch\n---\n\nCheck the shared prerelease version.\n',
  );
  run("node", [join(repoRoot, "node_modules/@changesets/cli/bin.js"), "version"], root);
  const publishable = packages.filter(({ manifest }) => !manifest.private);
  const next = publishable.map(({ directory, manifest }) => {
    const bumped = JSON.parse(readFileSync(join(root, relative(repoRoot, directory), "package.json"), "utf8")) as {
      version: string;
    };
    if (bumped.version === manifest.version || !bumped.version.includes("-alpha."))
      throw new Error(`${manifest.name} did not receive an alpha bump.`);
    console.log(`${manifest.name}: ${manifest.version} -> ${bumped.version}`);
    return { name: manifest.name, version: bumped.version };
  });
  const nextVersions = next.map((entry) => entry.version);
  // The same rule flyck doctor applies in an app: the fixed group shares one version.
  const drift = lockstepDrift(next);
  if (new Set(nextVersions).size !== 1 || drift.length > 0)
    throw new Error(
      `Changeset did not bump the entire fixed group together: ${drift.map((entry) => `${entry.name} is ${entry.version}, not ${entry.expected}`).join("; ") || "versions differ"}.`,
    );
  console.log(
    `Changeset dry run: ${nextVersions.length} packages share ${nextVersions[0]}. Disposable changes reverted by cleanup.`,
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
