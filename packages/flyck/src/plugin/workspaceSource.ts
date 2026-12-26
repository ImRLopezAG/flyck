import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, sep } from "node:path";
import type { Plugin } from "rolldown";

type ExportTarget = string | null | { [condition: string]: ExportTarget | undefined };

/** The conditions the app bundler resolves with, in the order it prefers them. */
const CONDITIONS = ["nitro-ui", "import", "default"];

/** `@scope/name/sub/path` → `["@scope/name", "./sub/path"]`; relative, absolute and virtual ids → undefined. */
export function splitSpecifier(source: string): [string, string] | undefined {
  if (source.startsWith(".") || source.startsWith("/") || source.startsWith("\0") || source.includes(":"))
    return undefined;
  const parts = source.split("/");
  const size = source.startsWith("@") ? 2 : 1;
  if (parts.length < size || parts.slice(0, size).some((part) => part === "")) return undefined;
  const rest = parts.slice(size).join("/");
  return [parts.slice(0, size).join("/"), rest === "" ? "." : `./${rest}`];
}

/**
 * Node's conditional-export rule: the first key in the map's own order that the resolver accepts
 * and whose branch resolves. A branch that matches no condition falls through to the next key; an
 * explicit `null` (returned as null) blocks the export.
 */
function conditionalTarget(target: ExportTarget | undefined): string | null | undefined {
  if (typeof target !== "object" || target === null) return target;
  for (const [condition, value] of Object.entries(target)) {
    if (!CONDITIONS.includes(condition)) continue;
    const resolved = conditionalTarget(value);
    if (resolved !== undefined) return resolved;
  }
  return undefined;
}

function exportTarget(target: ExportTarget | undefined): string | undefined {
  return conditionalTarget(target) ?? undefined;
}

/**
 * The subpath map of an `exports` field. A string, or an object whose keys are conditions rather
 * than subpaths, is shorthand for the `"."` entry, as Node reads it.
 */
function subpathExports(exports: unknown): Record<string, ExportTarget> {
  if (exports === undefined) return {};
  if (typeof exports === "object" && exports !== null && Object.keys(exports).some((key) => key.startsWith(".")))
    return exports as Record<string, ExportTarget>;
  return { ".": exports as ExportTarget };
}

/**
 * The source file a built export comes from: `./dist/ios/index.js` → `src/ios/index.ts` (or `.tsx`).
 * Undefined when the export isn't built output or its source isn't there.
 */
export function sourceForExport(folder: string, target: string): string | undefined {
  const match = /^\.\/dist\/(.+)\.js$/.exec(target);
  if (match === null) return undefined;
  for (const extension of [".ts", ".tsx"]) {
    const candidate = join(folder, "src", match[1]! + extension);
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

/** A workspace link: the installed package's real folder isn't inside any `node_modules`. */
function isLinked(realFolder: string) {
  return !realFolder.split(sep).includes("node_modules");
}

function findInstalledFolder(from: string, name: string): string | undefined {
  for (let folder = from; ; folder = dirname(folder)) {
    const candidate = join(folder, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return candidate;
    if (dirname(folder) === folder) return undefined;
  }
}

/** The directive the React Compiler skips a file for; rolldown warns about it once per module. */
const NO_MEMO = `"use no memo";`;

/** Rolldown's warning for a module-level directive it drops while bundling, such as the one added here. */
export function isNoMemoDirectiveLog(log: { code?: string; message: string }) {
  return log.code === "MODULE_LEVEL_DIRECTIVE" && log.message.includes("use no memo");
}

/**
 * Workspace-linked packages: development builds compile them from their `src`, not their `dist`,
 * and both builds keep the React Compiler off them.
 *
 * A linked package exports its built `dist`, which the dev server neither watches nor survives
 * being rebuilt under it: the build tool deletes `dist` first, so a bundle made mid-rebuild misses
 * modules. Resolving the export's source file instead makes the package part of the app's module
 * graph — an edit reloads like an app file, and rebuilding `dist` changes nothing the app loads.
 * Installed (non-linked) packages and release builds keep resolving `dist`.
 *
 * Every file of a linked package opts out of the React Compiler (`"use no memo"`), in dev and
 * release alike. The app bundler compiles every file outside `node_modules`, and a linked package
 * resolves to its real folder (`packages/x/src` in dev, `packages/x/dist` in release), which is
 * outside it. Installed packages ship uncompiled `dist` inside `node_modules`, so this makes a
 * monorepo app run the same package code as an installed one, in both builds.
 */
export function workspaceSourcePlugin(root: string, mode: "development" | "production" = "development"): Plugin {
  const installed = new Map<string, string | undefined>();
  const installedFolder = (from: string, name: string) => {
    const key = `${from}\0${name}`;
    if (!installed.has(key)) installed.set(key, findInstalledFolder(from, name));
    return installed.get(key);
  };
  const warned = new Set<string>();
  // folder → linked package's exports, or null when the package isn't linked.
  const manifests = new Map<string, { folder: string; exports: Record<string, ExportTarget> } | null>();
  const manifest = (folder: string) => {
    if (!manifests.has(folder)) {
      const real = realpathSync(folder);
      if (!isLinked(real)) manifests.set(folder, null);
      else {
        const json = JSON.parse(readFileSync(join(real, "package.json"), "utf8")) as { exports?: unknown };
        manifests.set(folder, { folder: real, exports: subpathExports(json.exports) });
      }
    }
    return manifests.get(folder);
  };
  // The linked packages' real folders, whose files opt out of the React Compiler.
  const packages = new Set<string>();
  return {
    name: "flyck:workspace-source",
    onLog(_level, log) {
      if (isNoMemoDirectiveLog(log)) return false;
      return undefined;
    },
    transform(code, id) {
      if (!/\.[cm]?[jt]sx?$/.test(id) || code.startsWith(NO_MEMO)) return null;
      for (const folder of packages) {
        if (!id.startsWith(folder) || id.slice(folder.length).split(sep).includes("node_modules")) continue;
        // Kept on the first line, so line numbers and source maps stay right.
        return { code: NO_MEMO + code, map: null };
      }
      return null;
    },
    resolveId(source, importer) {
      const split = splitSpecifier(source);
      if (split === undefined) return null;
      const [name, subpath] = split;
      // A virtual module (`\0…`) has no folder: resolve from the app, as the bundler does.
      const from = importer === undefined || !isAbsolute(importer) ? root : dirname(importer);
      const folder = installedFolder(from, name);
      if (folder === undefined) return null;
      const linked = manifest(folder);
      if (linked == null) return null;
      packages.add(linked.folder + sep);
      if (mode === "production") return null;
      const target = exportTarget(linked.exports[subpath]);
      const file = target === undefined ? undefined : sourceForExport(linked.folder, target);
      if (file === undefined) {
        // A built export whose source is missing loads `dist`, a second copy beside the sources.
        const key = `${name}${subpath.slice(1)}`;
        if (target !== undefined && target.startsWith("./dist/") && !warned.has(key)) {
          warned.add(key);
          this.warn(`${key} resolves to ${target}, but its source file is missing; using the built copy.`);
        }
        return null;
      }
      return file;
    },
  };
}

/**
 * Fails a development build whose output still imports another module. Hermes runs the bundle as
 * one script, so a leftover `import` (a dependency that couldn't be loaded) would ship a bundle
 * that can't start. Failing makes the dev server serve the build error instead, which the app
 * shows as its error sheet.
 */
export function selfContainedBundlePlugin(): Plugin {
  return {
    name: "flyck:self-contained-bundle",
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        const imports = [...chunk.imports, ...chunk.dynamicImports];
        if (imports.length > 0) {
          this.error(
            `The app bundle still imports ${imports.join(", ")}. A dependency couldn't be loaded; fix it and save again.`,
          );
        }
      }
    },
  };
}
