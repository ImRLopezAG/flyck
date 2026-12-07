import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { readSrcDirectory } from "flyck/plugin";
import type { I18nConfig } from "../config";
import { readOptions } from "./index";

const ENTRY = "@flyck/i18n/plugin";

/** The validated options of app.json's @flyck/i18n/plugin entry, or undefined without one. */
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
