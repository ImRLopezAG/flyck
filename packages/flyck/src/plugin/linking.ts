import type { Plugin } from "rolldown";
import { linkingPrefixes } from "../linking/linking";
import { linkingContributions, mergeLinking, type BuildContext } from "./registry";

/** The `linking` plugin option, as written in app.json. */
export interface LinkingPluginOptions {
  /** Custom URL schemes the app opens, such as `myapp` for `myapp://notes/42`. */
  schemes?: string[];
  /** Domains whose `https` links open the app: iOS universal links and Android app links. */
  domains?: string[];
}

const SCHEME = /^[a-z][a-z0-9+.-]*$/i;
const DOMAIN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
/** Schemes the operating system or the web own, which an app must not claim. */
const RESERVED = new Set(["http", "https", "file", "content", "javascript", "data", "about", "intent"]);

/**
 * Validates the `linking` option, naming the first wrong entry. Schemes and domains end up in
 * Info.plist, the entitlements and AndroidManifest.xml, so only plain names are accepted.
 */
export function parseLinking(input: unknown): LinkingPluginOptions {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error(`flyck/plugin option "linking" must be an object.`);
  }
  const linking: LinkingPluginOptions = {};
  for (const [key, value] of Object.entries(input)) {
    if (key !== "schemes" && key !== "domains") throw new Error(`Unknown flyck/plugin option "linking.${key}".`);
    if (!Array.isArray(value)) throw new Error(`linking.${key} must be an array of strings.`);
    for (const entry of value) {
      const valid =
        typeof entry === "string" &&
        (key === "schemes" ? SCHEME.test(entry) && !RESERVED.has(entry.toLowerCase()) : DOMAIN.test(entry));
      if (!valid) {
        throw new Error(
          key === "schemes"
            ? `linking.schemes entry ${JSON.stringify(entry)} must be a URL scheme like "myapp".`
            : `linking.domains entry ${JSON.stringify(entry)} must be a host name like "example.com".`,
        );
      }
    }
    // Schemes and host names are case-insensitive, as mergeLinking treats them; keep the first spelling.
    const seen = new Set<string>();
    linking[key] = (value as string[]).filter((entry) => {
      const folded = entry.toLowerCase();
      if (seen.has(folded)) return false;
      seen.add(folded);
      return true;
    });
  }
  return linking;
}

export const LINKING = "virtual:flyck/linking";
const RESOLVED = "\0flyck:linking";

/**
 * Serves flyck/entry the URL prefixes the app answers: the plugin's `linking` option plus the
 * schemes and domains installed packages contribute. Contributed callbacks, such as a sign-in
 * redirect, are served apart, because they must never route.
 */
export function linkingPlugin(context: BuildContext, linking: LinkingPluginOptions | undefined): Plugin {
  return {
    name: "flyck:linking",
    resolveId(source) {
      return source === LINKING ? RESOLVED : null;
    },
    load(id) {
      if (id !== RESOLVED) return null;
      const { schemes, domains, callbacks } = linkingContributions(context);
      const routing =
        linking === undefined && schemes.length === 0 && domains.length === 0
          ? []
          : linkingPrefixes(mergeLinking(linking, { schemes, domains, callbacks: [] }));
      return `export const prefixes = ${JSON.stringify(routing)};\nexport const authCallbacks = ${JSON.stringify(callbacks)};`;
    },
  };
}
