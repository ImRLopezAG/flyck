import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { RouterPluginOptions } from "../plugin/options";

/**
 * The options of an app.json `bundler.plugins` entry: `{}` when it is listed without options,
 * undefined when it is not listed.
 */
export function readAppEntry(root: string, name: string): unknown {
  const file = join(root, "app.json");
  if (!existsSync(file)) return undefined;
  const app = JSON.parse(readFileSync(file, "utf8")) as { bundler?: { plugins?: unknown[] } };
  for (const entry of app.bundler?.plugins ?? []) {
    if (entry === name) return {};
    if (Array.isArray(entry) && entry[0] === name) return entry[1] ?? {};
  }
  return undefined;
}

export type SetupOptions = RouterPluginOptions;
export function readSetupOptions(_root: string, core: RouterPluginOptions): SetupOptions {
  return core;
}
