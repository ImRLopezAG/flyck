import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { posixRelative } from "./paths";

/**
 * Suffix files: `name.widget.tsx`, `name.notification.tsx` and `name.task.ts` anywhere under the routes folder. They sit
 * beside the routes of the feature that owns them, but they are not routes: the route tree skips
 * them, and the package that owns the suffix collects them by id, the file name without the suffix.
 */
export const SUFFIX_KINDS = ["widget", "notification", "task"] as const;
export type SuffixKind = (typeof SUFFIX_KINDS)[number];

const SUFFIX_FILE = /\.(widget|notification|task)\.(tsx|ts|jsx|js)$/;
/** An id from a file name: lowercase words joined by hyphens, such as `next-order`. */
const SUFFIX_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/** The suffix a file name carries, or undefined for any other file. */
export function suffixKindOf(path: string): SuffixKind | undefined {
  return SUFFIX_FILE.exec(path)?.[1] as SuffixKind | undefined;
}

/** A suffix file's id: its name without the suffix, so `orders/next-order.widget.tsx` is `next-order`. */
export function suffixFileId(path: string): string {
  const name = path.split(/[\\/]/).at(-1)!;
  return name.replace(SUFFIX_FILE, "");
}

export interface SuffixFile {
  id: string;
  /** The absolute path. */
  file: string;
}

/**
 * Every `*.<kind>.ts(x)` file under the routes folder, by id. Dot-files, the ignore prefix and
 * paths `isIgnored` matches (`routeFileIgnorePattern`, such as `modules/`) are skipped, as the
 * route scan skips them. Two files with one id, or a name that is not an id, fail with the paths.
 */
export function scanSuffixFiles(
  routesDirectory: string,
  kind: SuffixKind,
  ignorePrefix = "-",
  isIgnored: (path: string) => boolean = () => false,
): SuffixFile[] {
  const found: SuffixFile[] = [];
  const visit = (directory: string) => {
    let entries;
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".") || (ignorePrefix !== "" && entry.name.startsWith(ignorePrefix))) continue;
      const path = join(directory, entry.name);
      if (isIgnored(path)) continue;
      if (entry.isDirectory()) {
        visit(path);
        continue;
      }
      if (suffixKindOf(entry.name) !== kind) continue;
      const id = suffixFileId(entry.name);
      if (!SUFFIX_ID.test(id)) {
        throw new Error(
          `${posixRelative(routesDirectory, path)}: a ${kind} id is the file name without ".${kind}", in lowercase words joined by hyphens, such as next-order.${kind}.ts${kind === "task" ? "" : "x"}.`,
        );
      }
      found.push({ id, file: path });
    }
  };
  visit(resolve(routesDirectory));
  checkUniqueIds(found, kind, routesDirectory);
  return found.sort((a, b) => a.id.localeCompare(b.id));
}

/** Fails when two files share an id, naming both. */
export function checkUniqueIds(files: readonly SuffixFile[], kind: string, base: string): void {
  const seen = new Map<string, string>();
  for (const { id, file } of files) {
    const other = seen.get(id);
    if (other !== undefined) {
      throw new Error(
        `Two ${kind}s have the id "${id}": ${posixRelative(base, other)} and ${posixRelative(base, file)}. ${kind[0]!.toUpperCase()}${kind.slice(1)} ids are global; rename one file.`,
      );
    }
    seen.set(id, file);
  }
}

/** What a stand-alone file may not reach. */
export interface StandaloneRules {
  /** True for the app's own files, which the check follows; anything else is a package. */
  isAppFile(path: string): boolean;
  /** True for an app file the suffix file must not import, directly or through a helper. */
  isForbiddenFile(path: string): boolean;
  /** The package a non-app module belongs to. */
  packageOf(path: string): string | undefined;
  /** Packages it must not import, such as the router itself. */
  forbiddenPackages: readonly string[];
}

/** The module graph as the bundler knows it: a module's static imports, resolved. */
export type ImportedIds = (id: string) => readonly string[] | undefined;

/**
 * The first forbidden module a suffix file reaches, with the import chain that reaches it, or
 * undefined. App files are followed; packages are checked by name and not followed.
 */
export function findForbiddenImport(
  entry: string,
  importedIds: ImportedIds,
  rules: StandaloneRules,
): string[] | undefined {
  const seen = new Set<string>([entry]);
  const queue: string[][] = [[entry]];
  while (queue.length > 0) {
    const chain = queue.shift()!;
    for (const raw of importedIds(chain.at(-1)!) ?? []) {
      const id = raw.split("?")[0]!;
      if (seen.has(id) || id.startsWith("\0")) continue;
      seen.add(id);
      if (!rules.isAppFile(id)) {
        const name = rules.packageOf(id);
        if (name !== undefined && rules.forbiddenPackages.includes(name)) return [...chain, name];
        continue;
      }
      if (rules.isForbiddenFile(id)) return [...chain, id];
      queue.push([...chain, id]);
    }
  }
  return undefined;
}

/** The error a stand-alone check reports: the chain from the suffix file to what it must not import. */
export function standaloneError(kind: SuffixKind, chain: readonly string[], root: string): string {
  const [entry, ...rest] = chain.map((id) => (id.startsWith("/") ? posixRelative(root, id) : id));
  const what =
    kind === "widget"
      ? "A widget renders to a layout without the app's screens, so it may import widget primitives, types and small helpers,"
      : kind === "notification"
        ? "A notification renders its content and view without the app's screens, so it may import notification primitives, types and small helpers,"
        : "A task runs in the background without the app's screens, so it may import packages, types and small helpers,";
  return (
    `${entry} must stand alone: it reaches ${rest.at(-1)} (${[entry, ...rest].join(" -> ")}). ${what} ` +
    `but not route files, the router or modules that pull them in. Move what it needs into a helper both can import.`
  );
}
