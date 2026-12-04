import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "rolldown";

export const THEME = "virtual:nitro-router/theme";
const RESOLVED = "\0nitro-router:theme";

/** The app's theme file, `src/theme.ts` or `src/theme.tsx`, when it has one. */
export function themeFile(root: string): string | undefined {
  return ["src/theme.ts", "src/theme.tsx"].map((path) => resolve(root, path)).find((path) => existsSync(path));
}

/**
 * Serves the app's theme to nitro-router/entry with the platform the build is for, so each
 * colour's `ios` or `android` value is chosen for that build. Tooling builds without a platform
 * fall back to the platform at runtime.
 */
export function themePlugin(root: string, platform: string | undefined): Plugin {
  return {
    name: "nitro-router:theme",
    resolveId(source) {
      return source === THEME ? RESOLVED : null;
    },
    load(id) {
      if (id !== RESOLVED) return null;
      const file = themeFile(root);
      const platformLine = `export const platform = ${JSON.stringify(platform === "ios" || platform === "android" ? platform : undefined)};`;
      if (file === undefined) return `export const theme = undefined;\n${platformLine}`;
      this.addWatchFile(file);
      return `export { default as theme } from ${JSON.stringify(file)};\n${platformLine}`;
    },
  };
}
