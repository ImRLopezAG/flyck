import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readTarball, repoRoot, run, verifyManifest, type PackedPackage } from "./pack-all";

/**
 * The diagnostics of a `skipLibCheck: false` run that belong to Flyck: errors in a published
 * `flyck` or `@flyck/*` declaration, or in the consumer's own file. Third-party declarations
 * (React Native types, use-intl, drizzle and others) are out of Flyck's control, so they stay
 * outside the strict check.
 */
export function flyckDiagnostics(output: string): string[] {
  return output
    .split("\n")
    .filter((line) => / error TS\d+:/.test(line))
    .filter((line) => !line.startsWith("node_modules/") || /node_modules\/(@flyck\/[^/]+|flyck)\/dist\//.test(line));
}

export function isolatedConsumerCheck(packs = join(repoRoot, "dist/packs")) {
  const packages = JSON.parse(readFileSync(join(packs, "manifest.json"), "utf8")) as PackedPackage[];
  const versions = new Map(packages.map(({ name, version }) => [name, version]));
  const root = mkdtempSync(join(tmpdir(), "flyck-isolated-"));
  try {
    const dependencies = Object.fromEntries(packages.map(({ name, tarball }) => [name, `file:${tarball}`]));
    // Optional peers, such as better-auth for @flyck/auth/better-auth, are what an app using
    // those entries installs; the strict pass needs them to resolve the entries' declarations.
    const optionalPeers: Record<string, string> = {};
    const imports = packages.flatMap(({ name, tarball }) => {
      const { manifest } = readTarball(tarball);
      verifyManifest(manifest, versions);
      const peers = (manifest.peerDependencies ?? {}) as Record<string, string>;
      const meta = (manifest.peerDependenciesMeta ?? {}) as Record<string, { optional?: boolean }>;
      for (const [peer, range] of Object.entries(peers)) {
        if (meta[peer]?.optional && !versions.has(peer)) optionalPeers[peer] = range;
      }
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
          devDependencies: {
            ...optionalPeers,
            typescript: "7.0.2",
            "@types/react": "19.3.0",
            "@types/node": "24.19.2",
          },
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
    // These must remain typed even when the consumer has no workspace navigation patches.
    if (versions.has("flyck")) {
      imports.push(`import type { NavigatorScreenOptions } from "flyck";
const stack: NavigatorScreenOptions["stack"] = {
  presentation: "fullScreen", headerTitle: ({ children }) => children, headerLargeTitle: true, sheetDismissible: false,
};
const tabs: NavigatorScreenOptions["tabs"] = { tabBarBadge: true, tabHidden: true, tabRole: "search" };`);
    }
    writeFileSync(join(root, "index.ts"), imports.join("\n") + "\n");
    run("pnpm", ["install", "--ignore-scripts"], root);
    if (versions.has("flyck")) run("bun", [join(repoRoot, "scripts/stock-navigation-consumer.mjs")], root);
    run("pnpm", ["exec", "tsc", "--noEmit"], root);
    // Flyck's own declarations must also pass a full library check.
    const strict = spawnSync("pnpm", ["exec", "tsc", "--noEmit", "--skipLibCheck", "false"], {
      cwd: root,
      encoding: "utf8",
    });
    const errors = flyckDiagnostics(`${strict.stdout}${strict.stderr}`);
    if (errors.length > 0) throw new Error(`Flyck declarations fail skipLibCheck: false:\n${errors.join("\n")}`);
    console.log(
      `Isolated consumer: ${packages.length} tarballs, ${imports.length} public entries passed bundler-resolution tsc, and Flyck's declarations pass skipLibCheck: false.`,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  isolatedConsumerCheck(process.argv[2]);
}
