import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { readSrcDirectory } from "../conventions";
import type { Plugin } from "rolldown";
import type { I18nConfig } from "../../i18n/config";
import { readOptions } from "./index";
import { INTL_ID, renderIntlPolyfills } from "./intlPolyfills";
import { CONFIG_ID } from "./virtualConfig";

const ENTRY = "nitro-router/plugin/i18n";
/** What nitro-router's entry imports: the i18n config when app.json enables i18n, else undefined. */
export const I18N_ENTRY = "virtual:nitro-router/i18n-entry";
const RESOLVED = "\0nitro-router:i18n-entry";
const RESOLVED_INTL = "\0nitro-router:i18n-intl";

/** The validated options of app.json's nitro-router/plugin/i18n entry, or undefined without one. */
export function readI18nEntry(root: string): I18nConfig | undefined {
  const file = join(root, "app.json");
  if (!existsSync(file)) return undefined;
  const app = JSON.parse(readFileSync(file, "utf8")) as { bundler?: { plugins?: unknown[] } };
  for (const entry of app.bundler?.plugins ?? []) {
    const srcDirectory = relative(root, readSrcDirectory(root)) || ".";
    if (Array.isArray(entry) && entry[0] === ENTRY) return readOptions(entry[1], srcDirectory);
    if (entry === ENTRY) return readOptions(undefined, srcDirectory);
  }
  return undefined;
}

/**
 * Serves the i18n config to nitro-router's entry when app.json lists nitro-router/plugin/i18n,
 * which serves the config itself; otherwise the entry runs without i18n.
 */
export function i18nEntryPlugin(root: string): Plugin {
  return {
    name: "nitro-router:i18n-entry",
    resolveId(source) {
      if (source === INTL_ID) return RESOLVED_INTL;
      return source === I18N_ENTRY ? RESOLVED : null;
    },
    load(id) {
      // The Intl APIs Hermes lacks, with data for the app's locales; nothing when i18n is off.
      if (id === RESOLVED_INTL) {
        this.addWatchFile(join(root, "app.json"));
        return renderIntlPolyfills(readI18nEntry(root)?.locales ?? []);
      }
      if (id !== RESOLVED) return null;
      this.addWatchFile(join(root, "app.json"));
      return readI18nEntry(root) === undefined
        ? "export const i18n = undefined;\n"
        : `export { default as i18n } from ${JSON.stringify(CONFIG_ID)};\n`;
    },
  };
}
