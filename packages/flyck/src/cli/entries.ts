import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ACTIVITY_ENTRY, parseActivity, type ActivityPluginOptions } from "../plugin/activity";
import { AUTH_ENTRY, parseAuth, type AuthPluginOptions } from "../plugin/auth";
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

/** The `flyck/plugin/auth` options, or undefined when app.json does not list the entry. */
export function readAuthEntry(root: string): AuthPluginOptions | undefined {
  const entry = readAppEntry(root, AUTH_ENTRY);
  return entry === undefined ? undefined : parseAuth(entry);
}

/** The `flyck/plugin/activity` options; empty when app.json does not list the entry. */
export function readActivityEntry(root: string): ActivityPluginOptions {
  return parseActivity(readAppEntry(root, ACTIVITY_ENTRY));
}

/** What `setup` writes from: the core options plus the feature entries it still writes for. */
export type SetupOptions = RouterPluginOptions & ActivityPluginOptions & { auth?: AuthPluginOptions | undefined };

export function readSetupOptions(root: string, core: RouterPluginOptions): SetupOptions {
  const auth = readAuthEntry(root);
  return { ...core, ...readActivityEntry(root), ...(auth === undefined ? {} : { auth }) };
}
