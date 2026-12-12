import { compile } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import type { Plugin } from "rolldown";
import {
  classNamePlugin,
  sharedStyles,
  validateSharedOptions,
  type PluginContext,
  type SharedPluginOptions,
} from "../core/plugin";
import { PRESET } from "./preset";

export type { PluginContext };

export interface TailwindPluginOptions extends SharedPluginOptions {
  /**
   * The app's Tailwind entry stylesheet. Defaults to `src/global.css`; the flyck plugin
   * (`@flyck/style/plugin/tailwind`) defaults to `global.css` in the routes folder instead.
   */
  css?: string;
  /** Components besides names containing "Text" that take Text props such as `text-lg`. */
  textComponents?: string[];
}

const require = createRequire(import.meta.url);
const FALLBACK_CSS = '@import "tailwindcss";';

/** Resolves `@import "tailwindcss"` to this package's Tailwind when the app has none of its own. */
async function resolveTailwind(id: string, base: string): Promise<string | undefined> {
  if (id !== "tailwindcss" && !id.startsWith("tailwindcss/")) return undefined;
  try {
    createRequire(join(base, "noop.js")).resolve("tailwindcss/package.json");
    return undefined;
  } catch {
    const root = dirname(require.resolve("tailwindcss/package.json"));
    const file = id === "tailwindcss" ? "index.css" : `${id.slice("tailwindcss/".length)}.css`;
    return join(root, file);
  }
}

/**
 * `flyck/plugin/tailwind` (or `@flyck/style/plugin/tailwind`): Tailwind v4 through its own
 * engine. Oxide scans the app for candidates, `@tailwindcss/node` builds their CSS, and the shared core
 * compiles it to Nitro UI props.
 */
export default function tailwindPlugin(context: PluginContext, options: TailwindPluginOptions = {}): Plugin[] {
  validateSharedOptions("tailwind", options);
  const shared = sharedStyles(context, "tailwind", options);
  const cssFile = resolve(context.root, options.css ?? "src/global.css");
  const dependencies = new Set<string>();
  let compiler: Awaited<ReturnType<typeof compile>> | undefined;
  let scanner: Scanner | undefined;
  const candidates = new Set<string>();

  const rebuild = () => {
    if (compiler === undefined) return;
    shared.sheet.set("tailwind", compiler.build([...candidates]), { filename: cssFile });
  };

  const setup = async () => {
    const css = existsSync(cssFile) ? await readFile(cssFile, "utf8") : FALLBACK_CSS;
    dependencies.clear();
    compiler = await compile(`${css}\n${PRESET}\n${options.preamble ?? ""}\n`, {
      base: dirname(cssFile),
      from: cssFile,
      onDependency: (path) => dependencies.add(path),
      customCssResolver: resolveTailwind,
    });
    const sources = compiler.sources.map((source) => ({ ...source }));
    if (compiler.root !== "none") {
      sources.push({ ...(compiler.root ?? { base: context.root, pattern: "**/*" }), negated: false });
    }
    scanner = new Scanner({ sources });
    candidates.clear();
    for (const candidate of scanner.scan()) candidates.add(candidate);
    rebuild();
  };

  const front: Plugin = {
    name: "nitro-style:tailwind",
    async buildStart() {
      // A watch rebuild starts here too; watchChange has already caught up with what changed.
      if (compiler === undefined) await setup();
      this.addWatchFile(cssFile);
      for (const dependency of dependencies) this.addWatchFile(dependency);
    },
    async watchChange(id) {
      if (id === cssFile || dependencies.has(id)) {
        await setup();
        return;
      }
      if (scanner === undefined) return;
      const extension = extname(id).slice(1);
      let added = false;
      for (const candidate of scanner.scanFiles([{ file: id, extension }])) {
        if (!candidates.has(candidate)) {
          candidates.add(candidate);
          added = true;
        }
      }
      if (added) rebuild();
    },
  };
  return shared.owner === "tailwind" ? [front, classNamePlugin(context, shared, options)] : [front];
}
