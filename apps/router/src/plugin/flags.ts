import type { Plugin } from "rolldown";
import { resolveConventions, type ConventionOptions } from "./conventions";

export const FLAGS = "virtual:nitro-router/flags";
const RESOLVED = "\0nitro-router:flags";

/** The app's flag declaration, `flagsEntry` or `flags.ts`/`flags.tsx` under `srcDirectory`, when it has one. */
export function flagsFile(root: string, options?: ConventionOptions): string | undefined {
  return resolveConventions(root, options).flagsEntry();
}

/**
 * Serves the app's flag declaration to nitro-router/entry, which registers it so a
 * flag's declared default and variants apply at runtime. The generated route tree registers
 * its type, so flag names are checked with no `declare module` in the app.
 */
export function flagsPlugin(root: string, options?: ConventionOptions): Plugin {
  return {
    name: "nitro-router:flags",
    resolveId(source) {
      return source === FLAGS ? RESOLVED : null;
    },
    load(id) {
      if (id !== RESOLVED) return null;
      const file = flagsFile(root, options);
      if (file === undefined) return "export const flags = undefined;";
      this.addWatchFile(file);
      return `export { default as flags } from ${JSON.stringify(file)};`;
    },
  };
}
