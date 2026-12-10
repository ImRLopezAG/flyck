import { transformAsync, type PluginItem } from "@babel/core";
import stylexBabelPlugin from "@stylexjs/babel-plugin";
import type { Plugin } from "rolldown";
import {
  classNamePlugin,
  createWarner,
  isTransformable,
  PREAMBLE_KEY,
  sharedStyles,
  validateSharedOptions,
  STYLEX_SOURCES,
  type PluginContext,
  type SharedPluginOptions,
} from "../core/plugin";

export type { PluginContext };

export interface StylexPluginOptions extends SharedPluginOptions {
  /** Extra modules StyleX's `create`, `props` and `defineVars` come from. */
  importSources?: string[];
  /** Components besides names containing "Text" that take Text props such as `color`. */
  textComponents?: string[];
}

/** One atomic rule from StyleX's compiler: its class (or variable) hash, its CSS and its cascade priority. */
type StylexRule = [hash: string, css: { ltr: string; rtl: string | null }, priority: number];

/**
 * `flyck/plugin/stylex` (or `@flyck/style/plugin/stylex`): StyleX through its official
 * Babel compiler. The compiler's `metadata.stylex` rules, one CSS rule per atomic class with its
 * priority, feed the shared core directly; no CSS file is written. Static `stylex.props()` calls compile
 * to class names the core turns into constants, and the rest resolve through the class table at runtime.
 */
export default function stylexPlugin(context: PluginContext, options: StylexPluginOptions = {}): Plugin[] {
  validateSharedOptions("stylex", options);
  const shared = sharedStyles(context, "stylex", options);
  const importSources = [...STYLEX_SOURCES, ...(options.importSources ?? [])];
  const warnFor = createWarner(context.root);
  const babelImportSources = importSources.map((from) => (from === "@stylexjs/stylex" ? from : { from, as: "stylex" }));
  const front: Plugin = {
    name: "nitro-style:stylex",
    buildStart() {
      // A negative order keeps the preamble ahead of StyleX's rules, whose orders are their priorities.
      if (options.preamble !== undefined) shared.sheet.set(PREAMBLE_KEY, options.preamble, { order: -1 });
    },
    transform: {
      // StyleX compiles first, so the className transform sees its static class names.
      order: "pre",
      async handler(code, id) {
        const file = id.split("?")[0]!;
        if (!isTransformable(file)) return null;
        if (!importSources.some((source) => code.includes(source))) return null;
        const result = await transformAsync(code, {
          filename: file,
          babelrc: false,
          configFile: false,
          sourceMaps: true,
          parserOpts: { plugins: ["jsx", "typescript"] },
          plugins: [
            [
              stylexBabelPlugin,
              {
                dev: context.mode === "development",
                runtimeInjection: false,
                treeshakeCompensation: true,
                importSources: babelImportSources,
                unstable_moduleResolution: { type: "commonJS", rootDir: context.root },
              },
            ] as PluginItem,
          ],
        });
        if (result?.code == null) return null;
        const rules = ((result.metadata as { stylex?: StylexRule[] } | undefined)?.stylex ?? []) as StylexRule[];
        for (const [hash, css, priority] of rules) {
          shared.sheet.set(`stylex:${hash}`, css.ltr, { filename: file, order: priority, tag: "stylex" });
        }
        const warnings = rules.flatMap(([hash, css]) =>
          shared.sheet.warningsFor(hash).map((warning) => ({
            ...warning,
            className: undefined,
            message: `${warning.message} (StyleX rule \`${css.ltr}\`)`,
          })),
        );
        warnFor((message) => this.warn(message), file, warnings);
        return { code: result.code, map: result.map ?? null };
      },
    },
  };
  return shared.owner === "stylex" ? [front, classNamePlugin(context, shared, options)] : [front];
}
