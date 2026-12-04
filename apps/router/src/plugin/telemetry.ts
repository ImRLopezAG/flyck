import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "rolldown";
const NOOP = "\0nitro-router:telemetry-noop";
const noopModule = `const noop = () => {}; export const telemetry = { setConsent: noop, track: noop, identify: noop, setOnline: noop, flush: async () => {} }; export const createTelemetry = () => ({ ...telemetry, record: noop, setRoute: noop, navigation: noop, captureError: noop });`;
/** Conservatively keeps telemetry for computed/spread root options; only proven absence removes it. */
export function declaresTelemetry(source: string): boolean {
  const text = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
  if (/\btelemetry\b/.test(text)) return true;
  return /\.\.\.|createRootRoute(?:WithContext)?[^;]*?\(\s*[^\s{)]/.test(text);
}
/** Installs telemetry before router construction, or replaces public calls with no-ops. */
export function telemetryPlugin(root: string, routesDirectory = "src/routes"): Plugin {
  let enabled = false;
  return {
    name: "nitro-router:telemetry",
    buildStart() {
      const candidates = [
        "__root.tsx",
        "__root.ts",
        "__root.jsx",
        "__root.js",
        "__root.ios.tsx",
        "__root.ios.ts",
        "__root.android.tsx",
        "__root.android.ts",
      ]
        .map((name) => resolve(root, routesDirectory, name))
        .filter(existsSync);
      enabled = candidates.length === 0 || candidates.some((file) => declaresTelemetry(readFileSync(file, "utf8")));
      for (const file of candidates) this.addWatchFile(file);
    },
    resolveId(source) {
      return !enabled && source === "nitro-router/telemetry" ? NOOP : null;
    },
    load(id) {
      return id === NOOP ? noopModule : null;
    },
    transform(code, id) {
      if (
        !enabled ||
        !/[/\\]entry[/\\]index\.(?:[cm]?js|tsx?)$/.test(id) ||
        !code.includes("virtual:nitro-router/router-entry")
      )
        return null;
      return { code: `import "nitro-router/telemetry";\n${code}`, map: null };
    },
  };
}
export default telemetryPlugin;
