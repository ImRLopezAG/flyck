import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/** One package of the workspace, as far as the docs lint needs it. */
interface WorkspacePackage {
  name: string;
  /** The subpaths of its `exports` map, such as `.` and `./plugin`. */
  subpaths: Set<string>;
}

/** Packages `flyck add` can't take: it writes only `dependencies`, and these belong in `devDependencies`. */
const DEV_ONLY = new Set(["@flyck/devtools", "@flyck/testing"]);

export interface DocsProblem {
  file: string;
  line: number;
  message: string;
}

/** Reads every package under `packagesRoot`, including the grouped ones such as `packages/device/*`. */
export function readWorkspacePackages(packagesRoot: string): Map<string, WorkspacePackage> {
  const packages = new Map<string, WorkspacePackage>();
  const visit = (folder: string, depth: number): void => {
    const manifest = join(folder, "package.json");
    if (existsSync(manifest)) {
      const json = JSON.parse(readFileSync(manifest, "utf8")) as {
        name?: string;
        exports?: Record<string, unknown>;
      };
      if (json.name !== undefined) {
        packages.set(json.name, {
          name: json.name,
          subpaths: new Set(Object.keys(json.exports ?? {})),
        });
      }
      return;
    }
    if (depth === 0) return;
    for (const entry of readdirSync(folder)) {
      const path = join(folder, entry);
      if (entry !== "node_modules" && statSync(path).isDirectory()) visit(path, depth - 1);
    }
  };
  visit(packagesRoot, 2);
  return packages;
}

function* mdxFiles(folder: string): Generator<string> {
  for (const entry of readdirSync(folder).sort()) {
    const path = join(folder, entry);
    if (statSync(path).isDirectory()) yield* mdxFiles(path);
    else if (path.endsWith(".mdx")) yield path;
  }
}

const SPECIFIER = /["'](flyck|@flyck\/[a-z0-9-]+)((?:\/[A-Za-z0-9._-]+)*)["']/g;
const INSTALL_LINE = /^\s*(?:\$\s*)?(?:bun|npm|pnpm|yarn)\s+(?:add|install|i)\b(.*)$/;
const ADD_LINE = /^\s*(?:\$\s*)?(?:(?:bunx|npx|pnpm\s+dlx|yarn\s+dlx)\s+)?flyck\s+add\b(.*)$/;
const DEPENDENCY_LINE = /^\s*"(@flyck\/[a-z0-9-]+|flyck|create-flyck)"\s*:/;

/**
 * Checks the code in the docs against the workspace:
 * - every package an install snippet names exists, and `flyck add` names a workspace package that isn't a devDependency-only tool;
 * - no import or plugin specifier names a package or subpath the workspace doesn't export, which includes the
 *   `flyck/<feature>` subpaths that moved into `@flyck/*`.
 */
export function lintDocs(contentRoot: string, packages: Map<string, WorkspacePackage>): DocsProblem[] {
  const problems: DocsProblem[] = [];
  for (const file of mdxFiles(contentRoot)) {
    const name = relative(contentRoot, file);
    let inFence = false;
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((text, index) => {
        const line = index + 1;
        const report = (message: string) => problems.push({ file: name, line, message });
        if (/^\s*```/.test(text)) {
          inFence = !inFence;
          return;
        }
        if (inFence) {
          const add = ADD_LINE.exec(text);
          if (add !== null) {
            for (const word of (add[1] ?? "").trim().split(/\s+/).filter(Boolean)) {
              if (word.startsWith("-") || word.startsWith("<")) continue;
              const target = word.startsWith("@flyck/") ? word : `@flyck/${word}`;
              const found = packages.get(target);
              if (found === undefined) report(`\`flyck add ${word}\` names ${target}, which is not in the workspace.`);
              else if (DEV_ONLY.has(target))
                report(
                  `\`flyck add ${word}\`: ${target} is a devDependency and \`flyck add\` writes only dependencies, so add it with \`bun add -d ${target}\`.`,
                );
            }
          }
          const install = INSTALL_LINE.exec(text);
          if (install !== null) {
            for (const word of (install[1] ?? "").trim().split(/\s+/)) {
              const bare = word.replace(/(?<=.)@[^/@]+$/, "");
              if (bare.startsWith("@flyck/") && !packages.has(bare))
                report(`install snippet names ${bare}, which is not in the workspace.`);
            }
          }
          const dependency = DEPENDENCY_LINE.exec(text);
          if (dependency !== null && !packages.has(dependency[1]!))
            report(`dependency ${dependency[1]} is not in the workspace.`);
        }
        for (const match of text.matchAll(SPECIFIER)) {
          const [, pkg, rest] = match as unknown as [string, string, string];
          const found = packages.get(pkg);
          if (found === undefined) {
            report(`"${pkg}${rest}" names a package that is not in the workspace.`);
            continue;
          }
          if (rest === "") continue;
          const subpath = `.${rest}`;
          if (!found.subpaths.has(subpath))
            report(
              pkg === "flyck"
                ? `"flyck${rest}" is not an export of flyck. Features moved to their @flyck/* package.`
                : `"${pkg}${rest}" is not an export of ${pkg}.`,
            );
        }
      });
  }
  return problems;
}
