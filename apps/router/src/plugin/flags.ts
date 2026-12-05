import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "rolldown";

export const FLAGS = "virtual:nitro-router/flags";
const RESOLVED = "\0nitro-router:flags";

/** The app's flag declaration, `src/flags.ts` or `src/flags.tsx`, when it has one. */
export function flagsFile(root: string): string | undefined {
  return ["src/flags.ts", "src/flags.tsx"].map((path) => resolve(root, path)).find((path) => existsSync(path));
}

/**
 * Serves the app's `src/flags.ts` declaration to nitro-router/entry, which registers it so a
 * flag's declared default and variants apply at runtime. The generated route tree registers
 * its type, so flag names are checked with no `declare module` in the app.
 */
export function flagsPlugin(root: string): Plugin {
  return {
    name: "nitro-router:flags",
    resolveId(source) {
      return source === FLAGS ? RESOLVED : null;
    },
    load(id) {
      if (id !== RESOLVED) return null;
      const file = flagsFile(root);
      if (file === undefined) return "export const flags = undefined;";
      this.addWatchFile(file);
      return `export { default as flags } from ${JSON.stringify(file)};`;
    },
  };
}
