import { existsSync, readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { Plugin } from "rolldown";
import { resolveConventions, type ConventionOptions } from "./conventions";
import { preludePath } from "./prelude";
import { isScannedRouteFile } from "./scan";
import {
  findForbiddenImport,
  scanSuffixFiles,
  standaloneError,
  suffixFileId,
  suffixKindOf,
  type SuffixFile,
  type SuffixKind,
} from "./suffixFiles";

/** Packages no suffix file may import: the router and the screen renderer. */
const FORBIDDEN_PACKAGES = ["flyck", "@flyck/ui", "nitro-ui-renderer", "nitro-ui-core", "react-native"];

const packageNames = new Map<string, string | undefined>();
/** The name in the nearest package.json above `file`. */
function packageNameOf(file: string): string | undefined {
  for (let folder = dirname(file); ; folder = dirname(folder)) {
    if (packageNames.has(folder)) return packageNames.get(folder);
    const manifest = join(folder, "package.json");
    if (existsSync(manifest)) {
      let name: string | undefined;
      try {
        name = (JSON.parse(readFileSync(manifest, "utf8")) as { name?: string }).name;
      } catch {
        name = undefined;
      }
      packageNames.set(folder, name);
      return name;
    }
    if (dirname(folder) === folder) return undefined;
  }
}

const inside = (folder: string, file: string) => {
  const path = relative(folder, file);
  return path !== "" && !path.startsWith("..") && !isAbsolute(path);
};

export interface SuffixPluginOptions {
  kind: SuffixKind;
  /** The file a new, empty suffix file is filled with. */
  template(id: string): string;
  /** Called after a suffix file is added or removed, so the owner regenerates what lists them. */
  onChange?(): void;
}

/**
 * A package's suffix files as a bundler plugin: it fills a new, empty `*.<kind>.ts(x)` with the
 * template while the dev server runs, tells the package when the set changes, and fails the build
 * when a suffix file reaches a route file or the router.
 */
export function suffixFilesPlugin(root: string, conventions: ConventionOptions, options: SuffixPluginOptions): Plugin {
  const paths = resolveConventions(root, conventions);
  const ignorePrefix = (conventions as { routeFileIgnorePrefix?: string }).routeFileIgnorePrefix ?? "-";
  const scan = () => scanSuffixFiles(paths.routesDirectory, options.kind, ignorePrefix, paths.isIgnored);
  const owned = (path: string) =>
    suffixKindOf(path) === options.kind && inside(paths.routesDirectory, resolve(path)) && !paths.isIgnored(path);
  const forbidden = new Set([paths.routerEntry, paths.generatedRouteTree, preludePath(paths.generatedRouteTree)]);
  const isRouteFile = (file: string) =>
    inside(paths.routesDirectory, file) &&
    suffixKindOf(file) === undefined &&
    !paths.isIgnored(file) &&
    isScannedRouteFile(relative(paths.routesDirectory, file), ignorePrefix);
  return {
    name: `flyck:${options.kind}-files`,
    async watchChange(id, change) {
      if (!owned(id)) return;
      if (change.event === "create") await scaffoldSuffixFile(id, (name) => options.template(name));
      if (change.event !== "update") options.onChange?.();
    },
    buildEnd(error) {
      if (error !== undefined) return;
      let files: SuffixFile[];
      try {
        files = scan();
      } catch (scanError) {
        this.error((scanError as Error).message);
      }
      for (const { file } of files) {
        if (this.getModuleInfo(file) === null) continue;
        const chain = findForbiddenImport(file, (id) => this.getModuleInfo(id)?.importedIds, {
          isAppFile: (id) => inside(paths.srcDirectory, id) && !id.includes("/node_modules/"),
          isForbiddenFile: (id) => forbidden.has(id) || isRouteFile(id),
          packageOf: packageNameOf,
          forbiddenPackages: FORBIDDEN_PACKAGES,
        });
        if (chain !== undefined) this.error(standaloneError(options.kind, chain, root));
      }
    },
  };
}

/** Fills an empty suffix file with its template; true when it wrote one. */
export async function scaffoldSuffixFile(path: string, template: (id: string) => string): Promise<boolean> {
  const content = await readFile(path, "utf8").catch(() => undefined);
  if (content === undefined || content.trim() !== "") return false;
  await writeFile(path, template(suffixFileId(path)));
  return true;
}
