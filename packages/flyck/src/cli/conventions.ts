import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";
import { resolveConventions } from "../plugin/conventions";
import type { RouterPluginOptions } from "../plugin/options";
import { posixRelative } from "../plugin/paths";
import { readCompilerOptionKeys } from "../plugin/tsconfigPaths";

const PLUGIN = "flyck/plugin";

/**
 * `setup --routes <dir>`: sets `routesDirectory` on app.json's flyck/plugin entry and
 * creates the folder under `srcDirectory`. Returns the paths written.
 */
export function applyRoutesDirectory(root: string, directory: string): string[] {
  const file = join(root, "app.json");
  const app = JSON.parse(readFileSync(file, "utf8")) as { bundler?: { plugins?: unknown[] } };
  const plugins = (app.bundler ??= {}).plugins ?? [];
  const index = plugins.findIndex((entry) => entry === PLUGIN || (Array.isArray(entry) && entry[0] === PLUGIN));
  const written: string[] = [];
  const current = index === -1 ? undefined : plugins[index];
  const options = (Array.isArray(current) ? (current[1] ?? {}) : {}) as Record<string, unknown>;
  if (options.routesDirectory !== directory) {
    const entry = [PLUGIN, { ...options, routesDirectory: directory }];
    if (index === -1) plugins.push(entry);
    else plugins[index] = entry;
    app.bundler.plugins = plugins;
    writeFileSync(file, `${JSON.stringify(app, null, 2)}\n`);
    written.push(file);
  }
  const folder = resolveConventions(root, {
    ...options,
    routesDirectory: directory,
  } as RouterPluginOptions).routesDirectory;
  if (!existsSync(folder)) {
    mkdirSync(folder, { recursive: true });
    written.push(folder);
  }
  return written;
}

/**
 * tsconfig.json with `moduleSuffixes`, so editors resolve `.ios` files first, and an `@/*` alias
 * to `srcDirectory`. Settings the file already has are left alone; returns undefined when
 * nothing changes or the app has no tsconfig.json.
 */
export function planTsconfig(root: string, options: RouterPluginOptions): { path: string; text: string } | undefined {
  const path = join(root, "tsconfig.json");
  if (!existsSync(path)) return undefined;
  const source = readFileSync(path, "utf8");
  const src = posixRelative(root, resolveConventions(root, options).srcDirectory) || ".";
  // Parsed through `extends`: a base's `paths` would be replaced (TypeScript doesn't merge them),
  // and a commented-out key isn't set. A file we can't parse is left alone.
  const keys = readCompilerOptionKeys(root);
  if (keys === undefined) return undefined;
  const lines: string[] = [];
  if (!keys.has("moduleSuffixes")) lines.push(`"moduleSuffixes": [".ios", ".android", ""]`);
  if (!keys.has("paths")) {
    lines.push(`"paths": { "@/*": [${JSON.stringify(`./${posix.join(src, "*")}`)}] }`);
  }
  if (lines.length === 0) return undefined;
  const opening = /"compilerOptions"\s*:\s*\{/.exec(source);
  let text: string;
  if (opening !== null) {
    const at = opening.index + opening[0].length;
    const empty = /^\s*\}/.test(source.slice(at));
    text = `${source.slice(0, at)}\n    ${lines.join(",\n    ")}${empty ? "\n  " : ","}${source.slice(at)}`;
  } else {
    const brace = source.indexOf("{");
    if (brace === -1) return undefined;
    const block = `\n  "compilerOptions": {\n    ${lines.join(",\n    ")}\n  }`;
    const empty = /^\s*\}/.test(source.slice(brace + 1));
    text = `${source.slice(0, brace + 1)}${block}${empty ? "\n" : ","}${source.slice(brace + 1)}`;
  }
  return { path, text };
}

const NEAR_MISSES: readonly { name: string; option: string; expected: string }[] = [
  { name: "themes.ts", option: "themeEntry", expected: "theme.ts" },
  { name: "themes.tsx", option: "themeEntry", expected: "theme.tsx" },
  { name: "flag.ts", option: "flagsEntry", expected: "flags.ts" },
  { name: "flag.tsx", option: "flagsEntry", expected: "flags.tsx" },
  { name: "task", option: "tasksDirectory", expected: "tasks" },
  { name: "route", option: "routesDirectory", expected: "routes" },
];

const ROUTE_SHAPED = /\bcreate(?:Root|File)Route\s*[(<]/;

/**
 * Warnings `doctor` prints about the folder layout: near-miss convention names under
 * `srcDirectory`, and route files that `routeFileIgnorePattern` keeps out of the tree.
 */
export function doctorConventions(root: string, options: RouterPluginOptions): string[] {
  const paths = resolveConventions(root, options);
  const warnings: string[] = [];
  if (existsSync(paths.srcDirectory)) {
    const names = new Set(readdirSync(paths.srcDirectory));
    for (const miss of NEAR_MISSES) {
      if (!names.has(miss.name) || names.has(miss.expected)) continue;
      if (options[miss.option as keyof RouterPluginOptions] !== undefined) continue;
      const shown = posixRelative(root, join(paths.srcDirectory, miss.name));
      warnings.push(
        `${shown} looks like ${miss.expected}, which flyck detects; rename it or set the "${miss.option}" option.`,
      );
    }
  }
  if (paths.ignorePattern !== undefined && existsSync(paths.routesDirectory)) {
    const visit = (directory: string) => {
      for (const name of readdirSync(directory)) {
        const path = join(directory, name);
        if (statSync(path).isDirectory()) {
          visit(path);
          continue;
        }
        if (!/\.[jt]sx?$/.test(name) || !paths.isIgnored(path)) continue;
        if (ROUTE_SHAPED.test(readFileSync(path, "utf8"))) {
          warnings.push(
            `${posixRelative(root, path)} defines a route, but routeFileIgnorePattern keeps it out of the route tree.`,
          );
        }
      }
    };
    visit(paths.routesDirectory);
  }
  return warnings;
}
