import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { chmod, chown, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { Generator, type Config } from "@tanstack/router-generator";
import { representative, type ScannedRoute } from "./scan";

// Helpers the route tree generator and the slot generator share.

/** `to` relative to `from`, with `/` separators. */
export const posixRelative = (from: string, to: string) => relative(from, to).split(/[\\/]/).join("/");

/** A route file path without its extension or `.ios`/`.android` suffix. */
export const withoutExtension = (path: string) => path.replace(/\.[cm]?[jt]sx?$/, "").replace(/\.(ios|android)$/, "");

/**
 * Writes the folder the generator scans: one file per route, with `.ios` and `.android`
 * variants collapsed onto their shared name, so TanStack's file naming never reads a platform
 * suffix as a path segment. Only changed files are rewritten, and stale ones are removed.
 */
export function syncMirror(mirror: string, routes: readonly ScannedRoute[]) {
  const wanted = new Map(routes.map((route) => [join(mirror, `${route.key}${route.extension}`), route]));
  const existing: string[] = [];
  const list = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) list(path);
      else existing.push(path);
    }
  };
  mkdirSync(mirror, { recursive: true });
  list(mirror);
  for (const path of existing) if (!wanted.has(path)) rmSync(path);
  for (const [path, route] of wanted) {
    writeIfChanged(path, readFileSync(representative(route), "utf8"));
  }
}

/** Rewrites the tree's imports of the scanned folder to the routes folder, without extensions. */
export function importsFromRoutes(treeDirectory: string, mirror: string, routesDirectory: string) {
  const scanned = posixRelative(treeDirectory, mirror);
  const real = posixRelative(treeDirectory, routesDirectory);
  const prefix = new RegExp(`(["'])(?:\\./)?${scanned.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/`, "g");
  return (code: string) => code.replace(prefix, (_match, quote: string) => `${quote}./${real}/`);
}

/**
 * The fs the generator writes through. The tree goes through a temporary file, so `rewrite`
 * runs on it before it replaces the real one.
 */
export function generatorFs(tree: string, rewrite: (code: string) => string) {
  return {
    stat: (path: string) => stat(path, { bigint: true }) as never,
    chmod,
    chown,
    writeFile: (path: string, content: string) => writeFile(path, content),
    async readFile(path: string) {
      try {
        const [fileContent, info] = await Promise.all([readFile(path, "utf8"), stat(path, { bigint: true })]);
        return { fileContent, stat: { mtimeMs: info.mtimeMs } };
      } catch {
        return "file-not-existing" as const;
      }
    },
    async rename(from: string, to: string) {
      if (resolve(to) === tree) await writeFile(from, rewrite(await readFile(from, "utf8")));
      await rename(from, to);
    },
  };
}

/**
 * TanStack's generator, without its "out of date" warnings: route files import from
 * nitro-router, which it always reports as out of date because it expects its own package.
 */
export function quietGenerator(config: Config, root: string, fs: ReturnType<typeof generatorFs>) {
  const generator = new Generator({ config, root, fs, writeRouteFiles: false });
  const logger = (generator as unknown as { logger: { warn(message: string): void } }).logger;
  const warn = logger.warn.bind(logger);
  logger.warn = (message: string) => {
    if (!message.includes("is out of date")) warn(message);
  };
  return generator;
}

/** Writes `text` to `path` only when it differs, so watchers see no change otherwise. */
export function writeIfChanged(path: string, text: string) {
  let current: string | undefined;
  try {
    current = readFileSync(path, "utf8");
  } catch {}
  if (current === text) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}
