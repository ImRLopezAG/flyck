import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface LoadEnvOptions {
  root: string;
  mode: string;
  platform: "ios" | "android" | undefined;
  prefix: string;
  processEnv: Record<string, string | undefined>;
}

/** Env file names from lowest to highest precedence, whether or not they exist. */
export function envFileNames(mode: string, platform: "ios" | "android" | undefined): string[] {
  const names = [".env", ".env.local", `.env.${mode}`, `.env.${mode}.local`];
  if (platform !== undefined) names.push(`.env.${platform}`, `.env.${platform}.local`);
  return names;
}

const LINE =
  /^[ \t]*(?:export[ \t]+)?([\w.-]+)[ \t]*=[ \t]*('(?:\\'|[^'])*'|"(?:\\"|[^"])*"|`(?:\\`|[^`])*`|[^#\r\n]*)?[ \t]*(?:#.*)?$/gm;

/** Parses dotenv syntax: comments, `export`, quoted values and `\n` escapes in double quotes. */
export function parseEnv(source: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [, name, raw = ""] of source.replace(/\r\n?/g, "\n").matchAll(LINE)) {
    let value = raw.trim();
    const quote = value[0];
    if ((quote === '"' || quote === "'" || quote === "`") && value.endsWith(quote) && value.length > 1) {
      value = value.slice(1, -1);
      if (quote === '"') value = value.replace(/\\n/g, "\n").replace(/\\r/g, "\r");
    }
    values[name!] = value;
  }
  return values;
}

/** Loads the env files for a build, overlays process variables and keeps only prefixed names. */
export function loadEnvFiles(options: LoadEnvOptions): Record<string, string> {
  return loadEnv(options).values;
}

/**
 * The prefixed env values for a build, and where each came from: the env file name that set it
 * last, or `process` for a process variable.
 */
export function loadEnv(options: LoadEnvOptions): { values: Record<string, string>; sources: Record<string, string> } {
  const merged: Record<string, string> = {};
  const origin: Record<string, string> = {};
  const fileValues = new Map<string, Set<string>>();
  for (const name of envFileNames(options.mode, options.platform)) {
    const path = join(options.root, name);
    if (!existsSync(path)) continue;
    for (const [key, value] of Object.entries(parseEnv(readFileSync(path, "utf8")))) {
      merged[key] = value;
      origin[key] = name;
      fileValues.set(key, (fileValues.get(key) ?? new Set()).add(value));
    }
  }
  // Bun loads `.env` files into the bundler's own process environment, so a process variable
  // holding a value one of these files sets is that file's copy, not an override.
  for (const [name, value] of Object.entries(options.processEnv)) {
    if (value !== undefined && fileValues.get(name)?.has(value) !== true) {
      merged[name] = value;
      origin[name] = "process";
    }
  }
  const values: Record<string, string> = {};
  const sources: Record<string, string> = {};
  for (const [name, value] of Object.entries(merged)) {
    if (!name.startsWith(options.prefix)) continue;
    values[name] = value;
    sources[name] = origin[name]!;
  }
  return { values, sources };
}
