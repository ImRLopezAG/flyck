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

function exportTarget(target: ExportTarget | undefined): string | undefined {
  while (typeof target === "object" && target !== null) {
    const conditions: { [condition: string]: ExportTarget | undefined } = target;
    const condition = CONDITIONS.find((name) => name in conditions);
    if (condition === undefined) return undefined;
    target = conditions[condition];
  }
  return typeof target === "string" ? target : undefined;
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

function installedFolder(from: string, name: string): string | undefined {
  for (let folder = from; ; folder = dirname(folder)) {
    const candidate = join(folder, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return candidate;
    if (dirname(folder) === folder) return undefined;
  }
}

/**
 * Development builds compile workspace-linked packages from their `src`, not their `dist`.
 *
 * A linked package exports its built `dist`, which the dev server neither watches nor survives
 * being rebuilt under it: the build tool deletes `dist` first, so a bundle made mid-rebuild misses
 * modules. Resolving the export's source file instead makes the package part of the app's module
 * graph — an edit reloads like an app file, and rebuilding `dist` changes nothing the app loads.
 * Installed (non-linked) packages and release builds keep resolving `dist`.
 *
 * Those sources opt out of the React Compiler (`"use no memo"`): the app bundler compiles every
 * file outside `node_modules`, and the packages ship uncompiled, so compiling them only in
 * development would run different code than a release build does.
 */
export function workspaceSourcePlugin(root: string): Plugin {
  // folder → linked package's exports, or null when the package isn't linked.
  const manifests = new Map<string, { folder: string; exports: Record<string, ExportTarget> } | null>();
  const manifest = (folder: string) => {
    if (!manifests.has(folder)) {
      const real = realpathSync(folder);
      if (!isLinked(real)) manifests.set(folder, null);
      else {
        const json = JSON.parse(readFileSync(join(real, "package.json"), "utf8")) as { exports?: unknown };
        const exports =
          typeof json.exports === "object" && json.exports !== null
            ? (json.exports as Record<string, ExportTarget>)
            : {};
        manifests.set(folder, { folder: real, exports });
      }
    }
    return manifests.get(folder);
  };
  // The `src/` folders resolved to, whose files opt out of the React Compiler.
  const sources = new Set<string>();
  return {
    name: "flyck:workspace-source",
    transform(code, id) {
      if (!/\.[cm]?[jt]sx?$/.test(id)) return null;
      for (const folder of sources) {
        // Kept on the first line, so line numbers and source maps stay right.
        if (id.startsWith(folder)) return { code: `"use no memo";${code}`, map: null };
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
      const target = exportTarget(linked.exports[subpath]);
      const file = target === undefined ? undefined : sourceForExport(linked.folder, target);
      if (file === undefined) return null;
      sources.add(join(linked.folder, "src") + sep);
      return file;
    },
  };
}

/**
 * Fails a development build whose output still imports another module. Hermes runs the bundle as
 * one script, so a leftover `import` (a dependency that couldn't be loaded) would ship a bundle
 * that can't start; failing keeps the last good bundle and shows the error sheet instead.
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
