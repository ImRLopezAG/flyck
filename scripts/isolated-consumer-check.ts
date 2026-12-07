import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readTarball, repoRoot, run, verifyManifest, type PackedPackage } from "./pack-all";

export function isolatedConsumerCheck(packs = join(repoRoot, "dist/packs")) {
  const packages = JSON.parse(readFileSync(join(packs, "manifest.json"), "utf8")) as PackedPackage[];
  const versions = new Map(packages.map(({ name, version }) => [name, version]));
  const root = mkdtempSync(join(tmpdir(), "flyck-isolated-"));
  try {
    const dependencies = Object.fromEntries(packages.map(({ name, tarball }) => [name, `file:${tarball}`]));
    const imports = packages.flatMap(({ name, tarball }) => {
      const { manifest } = readTarball(tarball);
      verifyManifest(manifest, versions);
      return Object.keys((manifest.exports ?? {}) as object)
        .filter((entry) => entry !== "./package.json" && !entry.includes("*"))
        .map((entry) => `import type {} from ${JSON.stringify(entry === "." ? name : name + entry.slice(1))};`);
    });
    writeFileSync(
      join(root, "package.json"),
      JSON.stringify(
        {
          private: true,
          type: "module",
          dependencies,
          devDependencies: { typescript: "7.0.2", "@types/react": "19.3.0", "@types/node": "24.19.2" },
        },
        null,
        2,
      ),
    );
    // Workspace settings are supported by both current pnpm and the pinned CI version.
    writeFileSync(
      join(root, "pnpm-workspace.yaml"),
      "overrides:\n" +
        Object.entries(dependencies)
          .map(([name, spec]) => `  ${JSON.stringify(name)}: ${JSON.stringify(spec)}`)
          .join("\n") +
        "\n",
    );
    writeFileSync(
      join(root, ".npmrc"),
      "node-linker=isolated\nhoist=false\nhoist-pattern[]=\npublic-hoist-pattern[]=\nstrict-peer-dependencies=false\n",
    );
    writeFileSync(
      join(root, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          noEmit: true,
          strict: true,
          skipLibCheck: true,
          module: "Preserve",
          moduleResolution: "Bundler",
          target: "ES2023",
          jsx: "react-jsx",
        },
        include: ["index.ts"],
      }),
    );
    writeFileSync(join(root, "index.ts"), imports.join("\n") + "\n");
    run("pnpm", ["install", "--ignore-scripts"], root);
    run("pnpm", ["exec", "tsc", "--noEmit"], root);
    console.log(
      `Isolated consumer: ${packages.length} tarballs, ${imports.length} public entries passed bundler-resolution tsc.`,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  isolatedConsumerCheck(process.argv[2]);
}
