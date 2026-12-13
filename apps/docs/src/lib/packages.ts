import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const repoUrl = "https://github.com/ImRLopezAG/flyck";

/** Workspace folders by package name: `@flyck/db` → `packages/db`. Read at build time. */
const folders = new Map<string, string>();
const root = resolve(process.cwd(), "../..");
for (const entry of readdirSync(join(root, "packages"), { withFileTypes: true })) {
  const manifest = join(root, "packages", entry.name, "package.json");
  if (!entry.isDirectory() || !existsSync(manifest)) continue;
  const { name } = JSON.parse(readFileSync(manifest, "utf8")) as { name?: string };
  if (name) folders.set(name, `packages/${entry.name}`);
}

export interface PageLinks {
  github?: string;
  npm?: string;
  changelog?: string;
}

/**
 * The links under a page's title: GitHub (the page's source file, else its package's folder), the
 * package on npm, and the package's CHANGELOG.md when it has one.
 */
export function pageLinks({ package: name, source }: { package?: string; source?: string }): PageLinks {
  const folder = name === undefined ? undefined : folders.get(name);
  return {
    github: source ? `${repoUrl}/blob/main/${source}` : folder ? `${repoUrl}/tree/main/${folder}` : undefined,
    npm: name ? `https://www.npmjs.com/package/${name}` : undefined,
    changelog:
      folder && existsSync(join(root, folder, "CHANGELOG.md"))
        ? `${repoUrl}/blob/main/${folder}/CHANGELOG.md`
        : undefined,
  };
}
