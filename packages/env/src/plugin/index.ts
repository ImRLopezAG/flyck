import { publishCatalog, readSrcDirectory } from "flyck/plugin";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import { rolldown, type Plugin } from "rolldown";
import { bunLoadedEnvFiles, envFileNames, loadEnv } from "./loadEnvFiles";
import { moduleBindingReferences } from "./scope";
import { validateEnv } from "./validate";

export interface EnvPluginContext {
  root: string;
  platform: "ios" | "android" | undefined;
  mode: "development" | "production";
}

export interface EnvPluginOptions {
  /** Only variables whose names start with this reach the bundle. Defaults to `NITRO_PUBLIC_`. */
  prefix?: string;
  /** The module that calls `defineEnv`, relative to `srcDirectory`. Defaults to `env.ts`. */
  schema?: string;
}

const ENV_MODULE = "@flyck/env";
const CAPTURE_MODULE = "\0flyck-env-capture";
/** Each schema load records into its own key, so builds for both platforms can load at once. */
let captureCount = 0;

interface Declaration {
  env: object;
  spec: Record<string, StandardSchemaV1>;
}

function readOptions(options: unknown): Required<EnvPluginOptions> {
  const value = (options ?? {}) as Record<string, unknown>;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new Error("@flyck/env/plugin options must be an object.");
  }
  for (const key of Object.keys(value)) {
    if (key !== "prefix" && key !== "schema") {
      throw new Error(`@flyck/env/plugin has no option ${key}; it accepts prefix and schema.`);
    }
  }
  for (const key of ["prefix", "schema"] as const) {
    if (value[key] !== undefined && typeof value[key] !== "string") {
      throw new Error(`@flyck/env/plugin option ${key} must be a string.`);
    }
  }
  const prefix = (value.prefix as string | undefined) ?? "NITRO_PUBLIC_";
  if (prefix === "") throw new Error("@flyck/env/plugin option prefix must not be empty.");
  return { prefix, schema: (value.schema as string | undefined) ?? "env.ts" };
}

/** Bundles and runs the schema module with a `defineEnv` that records each declaration. */
async function loadDeclarations(schemaPath: string): Promise<Map<string, Declaration>> {
  const name = `flyck.env.capture.${++captureCount}`;
  const key = Symbol.for(name);
  const capture: Plugin = {
    name: "flyck:env-capture",
    resolveId(source) {
      return source === ENV_MODULE ? CAPTURE_MODULE : null;
    },
    load(id) {
      if (id !== CAPTURE_MODULE) return null;
      return `export function defineEnv(spec) { const env = {}; globalThis[Symbol.for(${JSON.stringify(name)})].push({ env, spec: spec.public }); return env; }`;
    },
  };
  const bundle = await rolldown({ input: schemaPath, plugins: [capture], platform: "node", logLevel: "silent" });
  const directory = await mkdtemp(join(tmpdir(), "flyck-env-"));
  const declarations: Declaration[] = [];
  const global = globalThis as Record<symbol, unknown>;
  try {
    const { output } = await bundle.generate({ format: "esm" });
    const file = join(directory, "schema.mjs");
    await writeFile(file, output[0].code);
    global[key] = declarations;
    const exports = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<string, unknown>;
    const found = new Map<string, Declaration>();
    for (const [name, value] of Object.entries(exports)) {
      const declaration = declarations.find((entry) => entry.env === value);
      if (declaration === undefined) {
        throw new Error(`${schemaPath} may only export defineEnv results, but it exports ${name}.`);
      }
      found.set(name, declaration);
    }
    if (found.size === 0) throw new Error(`${schemaPath} must export the result of defineEnv.`);
    return found;
  } finally {
    delete global[key];
    await bundle.close();
    await rm(directory, { recursive: true, force: true });
  }
}

function literal(name: string, value: unknown): string {
  if (value === undefined) return "void 0";
  const json = JSON.stringify(value);
  if (json === undefined) throw new Error(`Env variable ${name} must validate to a JSON value.`);
  return json;
}

type Node = { type: string; start: number; end: number; [key: string]: unknown };

function walk(node: unknown, visit: (node: Node & Record<string, any>) => void): void {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit);
    return;
  }
  if (typeof node !== "object" || node === null || typeof (node as Node).type !== "string") return;
  visit(node as Node);
  for (const child of Object.values(node)) {
    if (typeof child === "object" && child !== null) walk(child, visit);
  }
}

/** The values readable from `object`: an imported env binding, or `import.meta.env`. */
function envFields(
  object: Node & Record<string, any>,
  locals: Map<string, Record<string, unknown>>,
  values: Record<string, unknown>,
  isEnvBinding: (node: Node) => boolean,
): Record<string, unknown> | undefined {
  if (object.type === "Identifier") return isEnvBinding(object) ? locals.get(object.name) : undefined;
  const isImportMetaEnv =
    object.type === "MemberExpression" &&
    !object.computed &&
    object.property.type === "Identifier" &&
    object.property.name === "env" &&
    object.object.type === "MetaProperty" &&
    object.object.meta.name === "import";
  return isImportMetaEnv ? values : undefined;
}

function languageOf(id: string): "js" | "jsx" | "ts" | "tsx" {
  const extension = /\.([cm]?[jt]sx?)(?:\?|$)/.exec(id)?.[1] ?? "js";
  if (extension.endsWith("tsx")) return "tsx";
  if (extension.endsWith("ts")) return "ts";
  return extension.endsWith("jsx") ? "jsx" : "js";
}

/** Loads, validates and inlines the app's public env variables. */
export default function envPlugin(context: EnvPluginContext, options: unknown): Plugin {
  const { prefix, schema } = readOptions(options);
  // The schema resolves from srcDirectory; `.env*` files stay at the app root.
  const schemaPath = resolve(readSrcDirectory(context.root), schema);
  let modules = new Map<string, string>();
  let values: Record<string, unknown> = {};
  let exportValues = new Map<string, Record<string, unknown>>();

  const envFiles = envFileNames(context.mode, context.platform).map((name) => join(context.root, name));
  /** Makes a module depend on every env file, so editing one transforms it again. */
  const watchEnvFiles = (plugin: { addWatchFile(id: string): void }) => {
    for (const file of envFiles) plugin.addWatchFile(file);
  };

  async function refresh() {
    const { values: loaded, sources } = loadEnv({
      root: context.root,
      mode: context.mode,
      platform: context.platform,
      prefix,
      processEnv: process.env,
      runtimeLoadedFiles: bunLoadedEnvFiles(),
    });
    const declarations = await loadDeclarations(schemaPath);
    modules = new Map();
    values = {};
    exportValues = new Map();
    const lines: string[] = [];
    for (const [exportName, { spec }] of declarations) {
      if (!/^[A-Za-z_$][\w$]*$/.test(exportName)) {
        throw new Error(`${schemaPath}: env export "${exportName}" must be a plain identifier.`);
      }
      const validated = await validateEnv(spec, loaded, prefix);
      Object.assign(values, validated);
      exportValues.set(exportName, validated);
      const fields = Object.entries(validated).map(
        ([name, value]) => `${JSON.stringify(name)}: ${literal(name, value)}`,
      );
      lines.push(`export const ${exportName} = /* @__PURE__ */ Object.freeze({ ${fields.join(", ")} });`);
    }
    modules.set(schemaPath, lines.join("\n"));
    // The devtools Env panel lists the public values and where each came from.
    if (context.mode === "development") {
      publishCatalog({
        env: Object.entries(values).map(([name, value]) => ({
          name,
          value: typeof value === "string" ? value : JSON.stringify(value),
          source: sources[name] ?? "schema default",
        })),
      });
    }
  }

  return {
    name: "flyck:env",
    async buildStart() {
      watchEnvFiles(this);
      this.addWatchFile(schemaPath);
      await refresh();
    },
    async watchChange(id) {
      // The dev server does not run buildStart again, so reload the values here; the modules
      // that depend on the env files are transformed again with them.
      if (id === schemaPath || envFiles.includes(id)) await refresh();
    },
    load(id) {
      const code = modules.get(id);
      if (code === undefined) return null;
      watchEnvFiles(this);
      return code;
    },
    async transform(code, id) {
      if (id === schemaPath || id.includes("/node_modules/")) return null;
      const exportNames = [...exportValues.keys()];
      if (!code.includes("import.meta.env.") && !exportNames.some((name) => code.includes(`${name}.`))) return null;
      const program = this.parse(code, { lang: languageOf(id) });
      // Local names bound to an env exported by the schema module.
      const locals = new Map<string, Record<string, unknown>>();
      for (const statement of program.body) {
        if (statement.type !== "ImportDeclaration") continue;
        const resolved = await this.resolve(statement.source.value, id);
        if (resolved?.id !== schemaPath) continue;
        for (const specifier of statement.specifiers) {
          if (specifier.type !== "ImportSpecifier") continue;
          const imported =
            specifier.imported.type === "Identifier" ? specifier.imported.name : specifier.imported.value;
          const fields = exportValues.get(String(imported));
          if (fields !== undefined) locals.set(specifier.local.name, fields);
        }
      }
      // Only references bound to the import count; a local of the same name shadows it.
      const isEnvBinding = moduleBindingReferences(program as never, new Set(locals.keys()));
      const edits: { start: number; end: number; text: string }[] = [];
      walk(program, (node) => {
        if (node.type !== "MemberExpression" || node.computed || node.property.type !== "Identifier") return;
        const fields = envFields(node.object, locals, values, isEnvBinding);
        if (fields !== undefined && Object.hasOwn(fields, node.property.name)) {
          edits.push({
            start: node.start,
            end: node.end,
            text: literal(node.property.name, fields[node.property.name]),
          });
        }
      });
      if (edits.length === 0) return null;
      watchEnvFiles(this);
      let output = code;
      for (const edit of edits.sort((a, b) => b.start - a.start)) {
        output = `${output.slice(0, edit.start)}(${edit.text})${output.slice(edit.end)}`;
      }
      return output;
    },
  };
}
