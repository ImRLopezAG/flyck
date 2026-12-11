import {
  contributeFooter,
  declareOptionKeys,
  injectRegistration,
  readRouterPluginEntry,
  resolveConventions,
  type BuildContext,
} from "flyck/plugin";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "rolldown";
const NOOP = "\0flyck:telemetry-noop";
/** Must mirror every key of the real `telemetry` and `createTelemetry()` exports (checked by a test). */
export const noopModule = `const noop = () => {}; export const telemetry = { setConsent: noop, track: noop, identify: noop, resetIdentity: noop, setOnline: noop, flush: async () => {} }; export const createTelemetry = () => ({ ...telemetry, record: noop, setRoute: noop, navigation: noop, captureError: noop });`;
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
    name: "flyck:telemetry",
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
      return !enabled && source === "@flyck/telemetry" ? NOOP : null;
    },
    load(id) {
      return id === NOOP ? noopModule : null;
    },
  };
}
export interface TelemetryPluginOptions {
  native?: { sentry?: { dsn: string | { env: string }; release?: string; environment?: string } };
  posthog?: boolean;
  /**
   * @deprecated No effect. Nitro UI 0.5.0 and later write a Release source map on every native
   * Release build; `flyck sourcemaps upload` reads it.
   */
  sourceMaps?: boolean;
}

export function parseTelemetryOptions(value: unknown): TelemetryPluginOptions {
  if (value === undefined) return {};
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error("Telemetry options must be an object.");
  const options = value as TelemetryPluginOptions;
  if (options.sourceMaps !== undefined && typeof options.sourceMaps !== "boolean")
    throw new Error("sourceMaps must be boolean.");
  if (options.posthog !== undefined && typeof options.posthog !== "boolean")
    throw new Error("posthog must be boolean.");
  if (options.native !== undefined) {
    const sentry = options.native?.sentry;
    if (!sentry || typeof sentry !== "object") throw new Error("native.sentry is required.");
    const dsn = sentry.dsn;
    if (
      !(typeof dsn === "string" && dsn.length > 0) &&
      !(
        typeof dsn === "object" &&
        dsn !== null &&
        typeof dsn.env === "string" &&
        /^[A-Za-z_][A-Za-z0-9_]*$/.test(dsn.env)
      )
    )
      throw new Error("native.sentry.dsn must be a DSN or { env: NAME }.");
    for (const key of ["release", "environment"] as const)
      if (sentry[key] !== undefined && typeof sentry[key] !== "string")
        throw new Error(`native.sentry.${key} must be a string.`);
  }
  return options;
}

export function resolveSentryDsn(options: TelemetryPluginOptions): string | undefined {
  const dsn = options.native?.sentry?.dsn;
  if (dsn === undefined) return undefined;
  const value = typeof dsn === "string" ? dsn : process.env[dsn.env];
  if (!value) throw new Error(`Telemetry: missing DSN environment variable ${typeof dsn === "string" ? "" : dsn.env}.`);
  const url = new URL(value);
  if (!["https:", "http:"].includes(url.protocol) || !url.username || !/\/\d+$/.test(url.pathname))
    throw new Error("Telemetry: invalid Sentry DSN.");
  return value;
}

/** The standalone app.json factory, distinct from the router's internal tree-shaking plugin. */
export default function telemetryAdapterPlugin(context: BuildContext, value?: unknown): Plugin[] {
  const options = parseTelemetryOptions(value);
  const plugin = telemetryPlugin(
    context.root,
    resolveConventions(context.root, readRouterPluginEntry(context.root)).routesDirectory,
  );
  declareOptionKeys(context, "@flyck/telemetry", { routeOptions: ["telemetry"], rootOptions: ["telemetry"] });
  contributeFooter(context, "@flyck/telemetry", () => ({ imports: ['import "@flyck/telemetry/register"'] }));
  return [
    injectRegistration(context, "@flyck/telemetry"),
    {
      ...plugin,
      name: "flyck:telemetry-adapters",
      options() {
        resolveSentryDsn(options);
      },
    },
  ];
}
