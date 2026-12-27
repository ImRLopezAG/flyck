import { existsSync } from "node:fs";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "rolldown";
import { compileClassName } from "./compile";
import { StyleSheet } from "./css";
import { transformClassNames } from "./jsx";
import type { StyleWarning } from "./types";

/** What Nitro UI's bundler passes a plugin listed in app.json. */
export interface PluginContext {
  root: string;
  platform: string | undefined;
  mode?: "development" | "production";
}

const RUNTIME = "virtual:nitro-style/runtime";
const TABLE = "virtual:nitro-style/table";
const RESOLVED_TABLE = "\0nitro-style:table";
const PLACEHOLDER = '"__NITRO_STYLE_TABLE__"';
// A minifier may switch the placeholder's quotes.
const PLACEHOLDER_PATTERN = /(["'])__NITRO_STYLE_TABLE__\1/;

/** StyleX import sources whose `props()` calls the className transform resolves. */
export const STYLEX_SOURCES = ["@stylexjs/stylex", "@flyck/style", "flyck/style"];

/** The runtime entry: the published package's own, or the TypeScript source when running from source. */
function runtimePath() {
  try {
    const path = fileURLToPath(import.meta.resolve("@flyck/style"));
    if (existsSync(path)) return path;
  } catch {
    // Not resolvable by name, as when running from source; fall back to the source entry.
  }
  const source = fileURLToPath(new URL("../index.ts", import.meta.url).href);
  if (existsSync(source)) return source;
  throw new Error("@flyck/style: cannot find the runtime entry");
}

interface Shared {
  sheet: StyleSheet;
  /** The first front end's name: only it registers the transform, so classes compile once. */
  owner: string;
}

const builds = new Map<string, Shared>();

/** The stylesheet both front ends add to, one per app root and platform. */
export function sharedStyles(context: PluginContext, name: string, options: SharedPluginOptions = {}): Shared {
  const key = `${context.root}\0${context.platform ?? ""}`;
  let shared = builds.get(key);
  if (shared === undefined) {
    shared = { sheet: new StyleSheet({ platform: context.platform }), owner: name };
    builds.set(key, shared);
  }
  shared.sheet.addRuntimeVariables(options.runtimeVariables ?? []);
  return shared;
}

export interface ClassNamePluginOptions {
  /** Components besides names containing "Text" that take Text props. */
  textComponents?: string[];
}

/** Options both front ends take. */
export interface SharedPluginOptions {
  /**
   * CSS added before the app's own, such as `:root` variables a library sets at runtime with
   * `setRootVariables`. The Tailwind front end compiles it with the app's stylesheet, so it may hold
   * `@theme` blocks.
   */
  preamble?: string;
  /**
   * Root variables besides `--color-theme-*` the app sets at runtime with `setRootVariables`, such as
   * `["--radius"]`. Classes reading them stay dynamic; classes reading other root variables compile to
   * constants.
   */
  runtimeVariables?: string[];
}

/** Checks the options both front ends share, naming the bad one. */
export function validateSharedOptions(name: string, options: unknown): SharedPluginOptions {
  if (typeof options !== "object" || options === null || Array.isArray(options)) {
    throw new Error(`@flyck/style/plugin/${name} options must be an object.`);
  }
  const { preamble, runtimeVariables } = options as SharedPluginOptions;
  if (preamble !== undefined && typeof preamble !== "string") {
    throw new Error(`@flyck/style/plugin/${name} option "preamble" must be a string.`);
  }
  if (
    runtimeVariables !== undefined &&
    (!Array.isArray(runtimeVariables) ||
      !runtimeVariables.every((variable) => typeof variable === "string" && /^--[\w-]+$/.test(variable)))
  ) {
    throw new Error(
      `@flyck/style/plugin/${name} option "runtimeVariables" must be an array of custom property names such as "--radius".`,
    );
  }
  return options as SharedPluginOptions;
}

/** The key the front ends add a preamble under; both share one, so it is added once. */
export const PREAMBLE_KEY = "preamble";

const SOURCE = /\.[cm]?[jt]sx?$/;

/** Whether a module id is app source the style plugins transform. */
export const isTransformable = (file: string) =>
  SOURCE.test(file) && !file.includes("/node_modules/") && !file.startsWith("\0");

/** Reports each warning once per file, naming the file. */
export function createWarner(root: string) {
  const reported = new Map<string, Set<string>>();
  return (warn: (message: string) => void, file: string, warnings: readonly StyleWarning[]) => {
    const seen = reported.get(file) ?? new Set<string>();
    reported.set(file, seen);
    for (const warning of warnings) {
      const subject = warning.className === undefined ? "" : ` (class \`${warning.className}\`)`;
      const message = `${relative(root, file)}: ${warning.message}${subject}`;
      if (seen.has(message)) continue;
      seen.add(message);
      warn(message);
    }
  };
}

/** Class names any string literal in the file might use, for warnings on classes built at runtime. */
export function literalClassNames(code: string): Set<string> {
  const names = new Set<string>();
  for (const match of code.matchAll(/(["'`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) {
    for (const name of match[2]!.split(/\s+/)) if (name !== "") names.add(name);
  }
  return names;
}

/**
 * The plugin shared by both front ends: rewrites `className` into Nitro UI props, serves the runtime and
 * the class table, and writes the table into the bundle once every module has been transformed.
 */
export function classNamePlugin(context: PluginContext, shared: Shared, options: ClassNamePluginOptions = {}): Plugin {
  const runtime = runtimePath();
  const warnFor = createWarner(context.root);
  return {
    name: "nitro-style:class-name",
    async resolveId(source, importer) {
      if (source === RUNTIME) {
        // Through the other plugins first, so a dev server that compiles linked packages from
        // source (flyck/plugin) gets the same @flyck/style module the components import.
        const resolved = await this.resolve("@flyck/style", importer, { skipSelf: true });
        return resolved?.id ?? runtime;
      }
      if (source === TABLE) return RESOLVED_TABLE;
      return null;
    },
    load(id) {
      if (id !== RESOLVED_TABLE) return null;
      return `import { registerStyleTable } from ${JSON.stringify(RUNTIME)};\nregisterStyleTable(${PLACEHOLDER});\n`;
    },
    transform(code, id) {
      const file = id.split("?")[0]!;
      if (!isTransformable(file)) return null;
      const result = transformClassNames(code, file, {
        compile: (className) => compileClassName(shared.sheet, className),
        runtime: RUNTIME,
        sideEffects: [TABLE],
        stylexSources: STYLEX_SOURCES,
        ...(options.textComponents && { textComponents: options.textComponents }),
        ...(context.mode === "development" && { inspect: true }),
      });
      const literal = [...literalClassNames(code)].flatMap((name) => shared.sheet.warningsFor(name));
      // The StyleX front end reports its own warnings, naming the StyleX rule rather than a class hash.
      const warnings = [...(result?.warnings ?? []), ...literal].filter((warning) => warning.tag !== "stylex");
      warnFor((message) => this.warn(message), file, warnings);
      return result === null ? null : { code: result.code, map: result.map };
    },
    renderChunk(code) {
      if (!PLACEHOLDER_PATTERN.test(code)) return null;
      const { classes, ...rest } = shared.sheet.table;
      const entries = Object.entries(classes).map(([name, layers]) => {
        // A computed "__proto__" key creates an own property without changing the prototype.
        const key = name === "__proto__" ? '["__proto__"]' : JSON.stringify(name);
        return `${key}:${JSON.stringify(layers)}`;
      });
      const expression = `{"classes":{${entries.join(",")}},${JSON.stringify(rest).slice(1)}`;
      return { code: code.replace(PLACEHOLDER_PATTERN, () => expression), map: null };
    },
  };
}
