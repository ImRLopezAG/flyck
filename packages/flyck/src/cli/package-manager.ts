import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type ManagerName = "bun" | "npm" | "pnpm" | "yarn";

export interface PackageManager {
  name: ManagerName;
  /** The version `packageManager` pins, without its hash. */
  version?: string;
  /** The package.json that pins it. */
  manifest?: string;
}

const lockfiles: [string, ManagerName][] = [
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"],
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["package-lock.json", "npm"],
];

function readJson(path: string): Record<string, unknown> | undefined {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

/**
 * The package manager an app uses: the nearest `packageManager` field from the app up through its
 * workspace, else the nearest lockfile, else bun.
 */
export function findPackageManager(root: string): PackageManager {
  let lockfile: ManagerName | undefined;
  for (let folder = root; ; folder = dirname(folder)) {
    const field = readJson(join(folder, "package.json"))?.packageManager;
    if (typeof field === "string") {
      const match = /^(bun|npm|pnpm|yarn)@([^+\s]+)/.exec(field);
      if (match !== null)
        return { name: match[1] as ManagerName, version: match[2]!, manifest: join(folder, "package.json") };
    }
    lockfile ??= lockfiles.find(([file]) => existsSync(join(folder, file)))?.[1];
    if (dirname(folder) === folder) return { name: lockfile ?? "bun" };
  }
}

/** How to run a package's binary, add a dependency and run a package.json script with this manager. */
export function managerCommands(name: ManagerName) {
  switch (name) {
    case "npm":
      return {
        exec: "npx",
        add: "npm install",
        run: (script: string, args = "") => `npm run ${script}${args && ` -- ${args}`}`,
      };
    case "pnpm":
      return {
        exec: "pnpm exec",
        add: "pnpm add",
        run: (script: string, args = "") => `pnpm ${script}${args && ` ${args}`}`,
      };
    case "yarn":
      return {
        exec: "yarn",
        add: "yarn add",
        run: (script: string, args = "") => `yarn ${script}${args && ` ${args}`}`,
      };
    default:
      return {
        exec: "bunx",
        add: "bun add",
        run: (script: string, args = "") => `bun run ${script}${args && ` -- ${args}`}`,
      };
  }
}
