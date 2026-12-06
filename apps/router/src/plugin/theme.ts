import type { Plugin } from "rolldown";
import { resolve } from "node:path";
import { generateMaterial } from "../cli/material";
import { resolveConventions, type ConventionOptions } from "./conventions";

export const THEME = "virtual:nitro-router/theme";
const RESOLVED = "\0nitro-router:theme";

/** The app's theme file, `themeEntry` or `theme.ts`/`theme.tsx` under `srcDirectory`, when it has one. */
export function themeFile(root: string, options?: ConventionOptions): string | undefined {
  return resolveConventions(root, options).themeEntry();
}

/**
 * Serves the app's theme to nitro-router/entry with the platform the build is for, so each
 * colour's `ios` or `android` value is chosen for that build. Tooling builds without a platform
 * fall back to the platform at runtime.
 */
export function themePlugin(root: string, platform: string | undefined, options?: ConventionOptions): Plugin {
  // Android's Material colour resources follow the theme: each Android build regenerates them,
  // before the native resources compile, and so does every edit of the theme file in watch mode.
  const android = platform === "android";
  return {
    name: "nitro-router:theme",
    buildStart() {
      if (!android) return;
      generateMaterial(root, options);
      const file = themeFile(root, options);
      if (file !== undefined) this.addWatchFile(file);
    },
    watchChange(id) {
      if (android && resolve(id) === themeFile(root, options)) generateMaterial(root, options);
    },
    resolveId(source) {
      return source === THEME ? RESOLVED : null;
    },
    load(id) {
      if (id !== RESOLVED) return null;
      const file = themeFile(root, options);
      const platformLine = `export const platform = ${JSON.stringify(platform === "ios" || platform === "android" ? platform : undefined)};`;
      if (file === undefined) return `export const theme = undefined;\n${platformLine}`;
      this.addWatchFile(file);
      return `export { default as theme } from ${JSON.stringify(file)};\n${platformLine}`;
    },
  };
}
