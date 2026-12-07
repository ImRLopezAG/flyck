import type { Plugin } from "rolldown";
import { resolveConventions, type ConventionOptions } from "flyck/plugin";

export const FLAGS = "virtual:flyck/flags";
const RESOLVED = "\0flyck:flags";
/** The module injected at the top of the app's router entry: it registers the extension and the declaration. */
export const FLAGS_REGISTER = "virtual:flyck/flags/register";
const RESOLVED_REGISTER = "\0flyck:flags/register";

/** The app's flag declaration, `flagsEntry` or `flags.ts`/`flags.tsx` under `srcDirectory`, when it has one. */
export function flagsFile(root: string, options?: ConventionOptions): string | undefined {
  return resolveConventions(root, options).flagsEntry();
}

/**
 * Serves the app's flag declaration to the registration module injected ahead of the router, so
 * a flag's declared default and variants apply before any route reads them. The generated route
 * tree registers its type, so flag names are checked with no `declare module` in the app.
 */
export function flagsPlugin(root: string, options?: ConventionOptions): Plugin {
  return {
    name: "flyck:flags",
    resolveId(source) {
      if (source === FLAGS) return RESOLVED;
      return source === FLAGS_REGISTER ? RESOLVED_REGISTER : null;
    },
    load(id) {
      if (id === RESOLVED_REGISTER) {
        return [
          'import { registerFlagDeclaration } from "@flyck/flags/register";',
          `import { flags } from ${JSON.stringify(FLAGS)};`,
          "registerFlagDeclaration(flags);",
        ].join("\n");
      }
      if (id !== RESOLVED) return null;
      const file = flagsFile(root, options);
      if (file === undefined) return "export const flags = undefined;";
      this.addWatchFile(file);
      return `export { default as flags } from ${JSON.stringify(file)};`;
    },
  };
}
