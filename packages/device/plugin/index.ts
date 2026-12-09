import {
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, extname, join, relative, sep } from "node:path";
import type { Plugin } from "rolldown";

/** The native modules `@flyck/device` ships, one folder and one subpath each. */
export const DEVICE_MODULES = ["audio", "clipboard", "haptics", "image-picker", "review"] as const;
export type DeviceModuleName = (typeof DEVICE_MODULES)[number];

/**
 * The options in app.json: `["@flyck/device/plugin", { "modules": ["audio", "haptics"] }]`.
 *
 * - `modules`: the APIs the app links. A list is the source of truth `flyck prepare` writes into
 *   app.json `modules`; `"auto"` (the default) links exactly the APIs the app's code imports.
 * - `strict`: a list that differs from what the code imports fails `flyck prepare` and the bundle,
 *   instead of warning.
 */
export interface DevicePluginOptions {
  modules?: "auto" | readonly DeviceModuleName[];
  strict?: boolean;
}
export interface ResolvedOptions {
  modules: "auto" | readonly DeviceModuleName[];
  strict: boolean;
}

const NAME = "@flyck/device/plugin";
const IMPORT = /^@flyck\/device\/(audio|clipboard|haptics|image-picker|review)(?:\/.*)?$/;
/** nitro-ui's default for app.json `modules` when the app does not set it. */
const DEFAULT_MODULES = ["Modules/*"];
/** The generated record of what the app uses and links, beside nitro-ui's own generated files. */
export const MANIFEST = ".nitro/flyck-device-modules.json";
/** Lists the linked and used APIs to app code and devtools. */
export const VIRTUAL_MODULE = "virtual:flyck/device/modules";
/** The `flyck/device` helpers, by the API each one loads. */
const CORE_HELPERS: Record<string, DeviceModuleName> = {
  haptics: "haptics",
  clipboard: "clipboard",
  useClipboard: "clipboard",
  review: "review",
  imagePicker: "image-picker",
};

function sorted(names: Iterable<DeviceModuleName>): DeviceModuleName[] {
  const set = new Set(names);
  return DEVICE_MODULES.filter((name) => set.has(name));
}

export function parseOptions(options: unknown): ResolvedOptions {
  if (options === undefined || options === null) return { modules: "auto", strict: false };
  if (typeof options !== "object" || Array.isArray(options))
    throw new Error(`${NAME}: options must be an object such as { "modules": ["audio"] }.`);
  const { modules = "auto", strict = false, ...rest } = options as Record<string, unknown>;
  const unknown = Object.keys(rest);
  if (unknown.length > 0) throw new Error(`${NAME}: unknown option ${unknown.map((key) => `"${key}"`).join(", ")}.`);
  if (typeof strict !== "boolean") throw new Error(`${NAME}: "strict" must be true or false.`);
  if (modules === "auto") return { modules, strict };
  if (!Array.isArray(modules))
    throw new Error(`${NAME}: "modules" must be "auto" or a list of ${DEVICE_MODULES.join(", ")}.`);
  for (const name of modules)
    if (!DEVICE_MODULES.includes(name))
      throw new Error(`${NAME}: unknown module ${JSON.stringify(name)}; use ${DEVICE_MODULES.join(", ")}.`);
  return { modules: sorted(modules as DeviceModuleName[]), strict };
}

/** The app.json entry that links one device module, for an app that installs the package normally. */
export function moduleEntry(name: DeviceModuleName, prefix = "node_modules/@flyck/device/"): string {
  return `${prefix}${name}`;
}

/** The real folder of the `@flyck/device` package the app at `root` resolves. */
function packageFolder(root: string): string | undefined {
  try {
    const require = createRequire(join(root, "package.json"));
    return realpathSync(dirname(require.resolve("@flyck/device/package.json")));
  } catch {
    return undefined;
  }
}

interface AppJson {
  modules?: unknown;
  bundler?: { plugins?: unknown };
}
const readApp = (root: string): AppJson => JSON.parse(readFileSync(join(root, "app.json"), "utf8")) as AppJson;
const modulePatterns = (app: AppJson): string[] =>
  Array.isArray(app.modules) ? app.modules.filter((p): p is string => typeof p === "string") : DEFAULT_MODULES;

/**
 * The device modules nitro-ui links into the app at `root`: those whose folder matches one of the
 * app.json `modules` patterns. nitro-ui reads that list in `nitro-ui prepare`, before any bundler
 * plugin runs, which is why `flyck prepare` writes it from the plugin options.
 */
export function linkedModules(root: string): Set<DeviceModuleName> {
  const patterns = modulePatterns(readApp(root));
  const folder = packageFolder(root);
  const linked = new Set<DeviceModuleName>();
  if (folder === undefined) return linked;
  for (const pattern of patterns) {
    // The same scan nitro-ui runs: each match is a folder holding a nitro.json.
    for (const path of globSync(join(pattern, "nitro.json"), { cwd: root })) {
      const directory = realpathSync(join(root, dirname(path)));
      const name = basename(directory) as DeviceModuleName;
      if (dirname(directory) === folder && DEVICE_MODULES.includes(name)) linked.add(name);
    }
  }
  return linked;
}

/** The options listed with `@flyck/device/plugin` in app.json, or undefined when the plugin is not listed. */
export function readPluginOptions(root: string): ResolvedOptions | undefined {
  const plugins = readApp(root).bundler?.plugins;
  if (!Array.isArray(plugins)) return undefined;
  for (const entry of plugins) {
    if (entry === NAME) return parseOptions(undefined);
    if (Array.isArray(entry) && entry[0] === NAME) return parseOptions(entry[1]);
  }
  return undefined;
}

// --- Import scanning -------------------------------------------------------------------------------

const SOURCE = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"]);
const SKIP = new Set(["node_modules", "ios", "android", "dist", "build", "public", "Modules"]);
const SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)["'](@flyck\/device\/[\w/-]+|flyck\/device)["']/g;

/** Drops comments so commented-out imports do not count. Leaves `//` inside URLs alone. */
function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
}

/** The device APIs one source file uses at runtime. Type-only imports link nothing. */
export function scanSource(code: string): Set<DeviceModuleName> {
  const used = new Set<DeviceModuleName>();
  const source = stripComments(code);
  for (const match of source.matchAll(SPECIFIER)) {
    const specifier = match[1]!;
    // The statement this specifier closes: from its `import`/`export` keyword to here.
    const start = Math.max(source.lastIndexOf("import", match.index), source.lastIndexOf("export", match.index));
    const statement = start === -1 ? match[0] : source.slice(start, match.index + match[0].length);
    if (/^(?:import|export)\s+type\b/.test(statement)) continue;
    if (specifier !== "flyck/device") {
      const api = IMPORT.exec(specifier)?.[1] as DeviceModuleName | undefined;
      if (api !== undefined) used.add(api);
      continue;
    }
    const names = /\{([^}]*)\}/.exec(statement)?.[1];
    if (names === undefined) {
      // `import * as device`, a re-export of everything or a dynamic import reaches every helper.
      if (!/^import\s+["']/.test(statement)) for (const api of Object.values(CORE_HELPERS)) used.add(api);
      continue;
    }
    for (const part of names.split(",")) {
      const name = part.trim();
      if (name === "" || name.startsWith("type ")) continue;
      const api = CORE_HELPERS[name.split(/\s+as\s+/)[0]!.trim()];
      if (api !== undefined) used.add(api);
    }
  }
  return used;
}

function sourceFiles(folder: string, files: string[] = []): string[] {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || SKIP.has(entry.name)) continue;
    const path = join(folder, entry.name);
    if (entry.isDirectory()) sourceFiles(path, files);
    else if (SOURCE.has(extname(entry.name)) && !entry.name.endsWith(".d.ts")) files.push(path);
  }
  return files;
}

/** Each device API the app's own source imports, with the files that import it. */
export function scanImports(root: string): Map<DeviceModuleName, string[]> {
  const found = new Map<DeviceModuleName, string[]>();
  for (const file of sourceFiles(root)) {
    for (const api of scanSource(readFileSync(file, "utf8"))) {
      const files = found.get(api) ?? [];
      files.push(relative(root, file));
      found.set(api, files);
    }
  }
  return new Map(sorted(found.keys()).map((api) => [api, found.get(api)!]));
}

// --- Planning and syncing --------------------------------------------------------------------------

export interface ModulesPlan {
  /** The device APIs app.json `modules` should link. */
  target: DeviceModuleName[];
  /** Entries to add to and remove from app.json `modules`. */
  added: DeviceModuleName[];
  removed: DeviceModuleName[];
  /** An explicit list that names an API the code never imports. */
  unusedDeclared: DeviceModuleName[];
  /** Code that imports an API the explicit list leaves out. */
  usedUndeclared: DeviceModuleName[];
  /** Problems that fail in strict mode, or always for an API the code imports but nothing links. */
  errors: string[];
  warnings: string[];
}

/** What app.json `modules` should link, given the options, the APIs the code imports and what is linked now. */
export function planModules(
  options: ResolvedOptions,
  used: Iterable<DeviceModuleName>,
  linked: Iterable<DeviceModuleName>,
): ModulesPlan {
  const usedSet = new Set(used);
  const linkedSet = new Set(linked);
  const target = options.modules === "auto" ? sorted(usedSet) : sorted(options.modules);
  const targetSet = new Set(target);
  const unusedDeclared = options.modules === "auto" ? [] : target.filter((api) => !usedSet.has(api));
  const usedUndeclared = sorted(usedSet).filter((api) => !targetSet.has(api));
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const api of usedUndeclared)
    errors.push(
      `the app imports @flyck/device/${api}, but the plugin's "modules" leaves it out. Add "${api}" to it or remove the import.`,
    );
  for (const api of unusedDeclared)
    (options.strict ? errors : warnings).push(
      `"${api}" is in the plugin's "modules" but nothing imports it, so its native code ships unused.`,
    );
  return {
    target,
    added: target.filter((api) => !linkedSet.has(api)),
    removed: sorted(linkedSet).filter((api) => !targetSet.has(api)),
    unusedDeclared,
    usedUndeclared,
    errors,
    warnings,
  };
}

const isDeviceEntry = (entry: unknown) => typeof entry === "string" && entry.includes("@flyck/device/");

/** The path prefix app.json entries use to reach the package: kept from the app's own entries, else found. */
export function entryPrefix(root: string, modules: readonly unknown[] = []): string {
  for (const entry of modules)
    if (typeof entry === "string") {
      const at = entry.indexOf("@flyck/device/");
      if (at !== -1) return entry.slice(0, at + "@flyck/device/".length);
    }
  for (let folder = root, up = ""; ; folder = dirname(folder), up += "../") {
    if (existsSync(join(folder, "node_modules/@flyck/device/package.json"))) return `${up}node_modules/@flyck/device/`;
    if (dirname(folder) === folder) return "node_modules/@flyck/device/";
  }
}

/** app.json `modules` with the device entries replaced by `target`. Other entries keep their place. */
export function syncedModules(root: string, current: unknown, target: readonly DeviceModuleName[]): string[] {
  const list = Array.isArray(current) ? current : DEFAULT_MODULES;
  const prefix = entryPrefix(root, list);
  return [
    ...list.filter((entry): entry is string => typeof entry === "string" && !isDeviceEntry(entry)),
    ...sorted(target).map((api) => moduleEntry(api, prefix)),
  ];
}

/** The span of the top-level `"modules"` value in app.json, so a rewrite leaves the rest of the file as it is. */
function topLevelValue(text: string, key: string): [number, number] | undefined {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (char === '"') {
      let end = i + 1;
      while (text[end] !== '"') end += text[end] === "\\" ? 2 : 1;
      const isKey = depth === 1 && /^\s*:/.test(text.slice(end + 1));
      if (isKey && text.slice(i + 1, end) === key) {
        const start = text.indexOf(":", end) + 1;
        let j = start;
        while (/\s/.test(text[j]!)) j++;
        let inner = 0;
        for (let k = j; k < text.length; k++) {
          const c = text[k]!;
          if (c === '"') {
            k++;
            while (text[k] !== '"') k += text[k] === "\\" ? 2 : 1;
          } else if (c === "[" || c === "{") inner++;
          else if (c === "]" || c === "}") {
            inner--;
            if (inner === 0) return [j, k + 1];
          }
        }
        return undefined;
      }
      i = end;
    } else if (char === "{" || char === "[") depth++;
    else if (char === "}" || char === "]") depth--;
  }
  return undefined;
}

/** Writes `modules` into app.json text, touching only that value (or adding it after `name`). */
export function writeModules(text: string, modules: readonly string[]): string {
  const indent = /\n(\s+)"/.exec(text)?.[1] ?? "  ";
  const value = `[\n${modules.map((entry) => `${indent}${indent}${JSON.stringify(entry)}`).join(",\n")}\n${indent}]`;
  const span = topLevelValue(text, "modules");
  if (span !== undefined) return text.slice(0, span[0]) + value + text.slice(span[1]);
  const open = text.indexOf("{") + 1;
  return `${text.slice(0, open)}\n${indent}"modules": ${value},${text.slice(open)}`;
}

export interface Manifest {
  modules: "auto" | DeviceModuleName[];
  strict: boolean;
  used: DeviceModuleName[];
  linked: DeviceModuleName[];
  /** True when the code imports an API that is not linked, or links one nothing imports. */
  needsPrepare: boolean;
}

export function writeManifest(root: string, manifest: Manifest): string {
  const path = join(root, MANIFEST);
  const text = `${JSON.stringify(manifest, null, 2)}\n`;
  if (existsSync(path) && readFileSync(path, "utf8") === text) return path;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
}

export interface PrepareResult {
  /** Lines to print. */
  lines: string[];
  errors: string[];
  written: string[];
}

/**
 * The `flyck prepare` step: scans the app's imports, compares them with the plugin options and syncs
 * the device entries of app.json `modules`. With `check`, it writes nothing and reports drift as an error.
 */
export function prepareModules(root: string, { check = false }: { check?: boolean } = {}): PrepareResult {
  const options = readPluginOptions(root);
  if (options === undefined) return { lines: [], errors: [], written: [] };
  const imports = scanImports(root);
  const linked = linkedModules(root);
  const plan = planModules(options, imports.keys(), linked);
  const label = options.modules === "auto" ? "auto" : `[${options.modules.join(", ")}]`;
  const lines = [`device modules (${label}${options.strict ? ", strict" : ""}):`];
  for (const api of DEVICE_MODULES) {
    const files = imports.get(api);
    const mark = plan.added.includes(api)
      ? "+"
      : plan.removed.includes(api)
        ? "-"
        : plan.target.includes(api)
          ? "="
          : " ";
    if (mark === " " && files === undefined) continue;
    const where =
      files === undefined
        ? "not imported"
        : `imported by ${files.slice(0, 2).join(", ")}${files.length > 2 ? ` and ${files.length - 2} more` : ""}`;
    lines.push(`  ${mark} ${api.padEnd(12)} ${where}`);
  }
  if (plan.added.length > 0) lines.push(`  added: ${plan.added.join(", ")}`);
  if (plan.removed.length > 0) lines.push(`  removed: ${plan.removed.join(", ")}`);
  if (plan.unusedDeclared.length > 0) lines.push(`  unused but declared: ${plan.unusedDeclared.join(", ")}`);
  if (plan.usedUndeclared.length > 0) lines.push(`  used but undeclared: ${plan.usedUndeclared.join(", ")}`);
  for (const warning of plan.warnings) lines.push(`  warning: ${warning}`);
  const errors = [...plan.errors];
  const changed = plan.added.length > 0 || plan.removed.length > 0;
  const written: string[] = [];
  if (check) {
    if (changed) errors.push('app.json "modules" is out of date; run flyck prepare.');
  } else if (errors.length === 0) {
    if (changed) {
      const path = join(root, "app.json");
      const text = readFileSync(path, "utf8");
      const modules = syncedModules(root, (JSON.parse(text) as AppJson).modules, plan.target);
      writeFileSync(path, writeModules(text, modules));
      written.push(path);
      lines.push("  native code changed: rebuild the app (nitro-ui ios / nitro-ui android).");
    }
    written.push(
      writeManifest(root, {
        modules: options.modules === "auto" ? "auto" : [...options.modules],
        strict: options.strict,
        used: [...imports.keys()],
        linked: plan.target,
        needsPrepare: false,
      }),
    );
  }
  return { lines, errors, written };
}

/** The contribution `flyck prepare` runs before `nitro-ui prepare`. */
export const prepare = [{ name: "device modules", run: prepareModules }];

// --- Bundler plugin --------------------------------------------------------------------------------

/** The error for an import of a device module the app does not link. */
export function notLinkedMessage(name: DeviceModuleName): string {
  return (
    `${NAME}: the app imports @flyck/device/${name}, but its native module is not linked. ` +
    `Run flyck prepare (with "modules": "auto", or after adding "${name}" to the plugin's "modules"), ` +
    `then rebuild the app with nitro-ui ios / nitro-ui android.`
  );
}

const isAppFile = (id: string) =>
  !id.includes(`${sep}node_modules${sep}`) && !id.startsWith("\0") && SOURCE.has(extname(id.split("?")[0]!));

/**
 * Keeps the bundle and the linked native code in step. It fails the build when the app imports an
 * `@flyck/device/<module>` that app.json `modules` does not link, and while `nitro-ui start` rebuilds
 * it follows each file's imports: when an API's first import appears or its last one goes away it
 * says that a native rebuild is needed. Bundles of the whole app record what they use in
 * `.nitro/flyck-device-modules.json`. It also serves `virtual:flyck/device/modules`.
 *
 * Whether a declared module is unused is `flyck prepare`'s call: a test bundle sees only part of the app.
 */
export default function plugin(context: { root: string; mode?: string }, options?: unknown): Plugin {
  const resolved = parseOptions(options);
  const dev = context.mode === "development";
  const appJson = join(context.root, "app.json");
  let linked: Set<DeviceModuleName> = new Set();
  let appStamp = -1;
  let wholeApp = false;
  /** The device APIs each app file imports, kept across watch rebuilds. */
  const byFile = new Map<string, Set<DeviceModuleName>>();
  let previous: DeviceModuleName[] | undefined;
  return {
    name: "flyck:device",
    buildStart(input) {
      this.addWatchFile(appJson);
      const stamp = statSync(appJson).mtimeMs;
      if (stamp !== appStamp) {
        appStamp = stamp;
        linked = linkedModules(context.root);
        const entry = (readApp(context.root) as { entry?: unknown }).entry;
        const appEntry = join(context.root, typeof entry === "string" ? entry : "src/index.tsx");
        const inputs = typeof input.input === "string" ? [input.input] : Object.values(input.input ?? {});
        wholeApp = inputs.some((path) => join(context.root, path) === appEntry || path === appEntry);
      }
    },
    resolveId(source) {
      if (source === VIRTUAL_MODULE) return `\0${VIRTUAL_MODULE}`;
      const match = IMPORT.exec(source);
      if (match === null) return null;
      const name = match[1] as DeviceModuleName;
      if (!linked.has(name)) this.error(notLinkedMessage(name));
      return null;
    },
    load(id) {
      if (id !== `\0${VIRTUAL_MODULE}`) return null;
      return `export const linked = ${JSON.stringify(sorted(linked))};\nexport const modules = ${JSON.stringify(resolved.modules)};\n`;
    },
    transform(code, id) {
      if (!isAppFile(id)) return null;
      const used = scanSource(code);
      if (used.size > 0) byFile.set(id, used);
      else byFile.delete(id);
      return null;
    },
    buildEnd(error) {
      if (error) return;
      const live = new Set(this.getModuleIds());
      for (const id of byFile.keys()) if (!live.has(id)) byFile.delete(id);
      const used = sorted([...byFile.values()].flatMap((apis) => [...apis]));
      const unlinked = used.filter((api) => !linked.has(api));
      // Imports of unlinked APIs already failed in resolveId; this covers calls through flyck/device,
      // which a release build must not ship and a dev build reports so the app can be rebuilt.
      if (!dev && unlinked.length > 0) this.error(notLinkedMessage(unlinked[0]!));
      if (wholeApp) {
        const plan = planModules(resolved, used, linked);
        writeManifest(context.root, {
          modules: resolved.modules === "auto" ? "auto" : [...resolved.modules],
          strict: resolved.strict,
          used,
          linked: sorted(linked),
          needsPrepare: plan.added.length > 0 || plan.removed.length > 0,
        });
      }
      const before = previous;
      previous = used;
      if (before === undefined) {
        for (const api of unlinked) this.warn(notLinkedMessage(api));
        return;
      }
      for (const api of used)
        if (!before.includes(api) && !linked.has(api))
          this.warn(
            `${NAME}: native rebuild needed: the app now uses @flyck/device/${api}, which is not linked. Run flyck prepare, then nitro-ui ios / nitro-ui android.`,
          );
      for (const api of before)
        if (!used.includes(api) && linked.has(api))
          this.warn(
            `${NAME}: nothing imports @flyck/device/${api} anymore. ${
              resolved.modules === "auto"
                ? "Run flyck prepare, then rebuild the app, to drop its native code."
                : `Remove "${api}" from the plugin's "modules", run flyck prepare and rebuild the app to drop its native code.`
            }`,
          );
    },
  };
}
