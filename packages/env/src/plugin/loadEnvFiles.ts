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
  /^[ \t]*(?:export[ \t]+)?([\w.-]+)[ \t]*=[ \t]*('[^']*'|"(?:\\"|[^"])*"|`[^`]*`|[^#\r\n]*)?[ \t]*(?:#.*)?$/gm;

/**
 * Parses dotenv syntax: comments, `export`, quoted values and `\n` escapes in double quotes.
 * Single and backtick quotes hold no escapes: a `\` in them is a literal character. A
 * `__proto__` name is ignored, with one warning naming `file`.
 */
export function parseEnv(source: string, file = ".env"): Record<string, string> {
  const values: Record<string, string> = {};
  let warned = false;
  for (const [, name, raw = ""] of source.replace(/\r\n?/g, "\n").matchAll(LINE)) {
    if (name === "__proto__") {
      if (!warned) console.warn(`${file}: ignoring the name "__proto__".`);
      warned = true;
      continue;
    }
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
  // Null-prototype records: no name read from a file or the process can reach a prototype.
  const merged: Record<string, string> = Object.create(null);
  const origin: Record<string, string> = Object.create(null);
  for (const name of envFileNames(options.mode, options.platform)) {
    const path = join(options.root, name);
    if (!existsSync(path)) continue;
    for (const [key, value] of Object.entries(parseEnv(readFileSync(path, "utf8"), name))) {
      merged[key] = value;
      origin[key] = name;
    }
  }
  // A value already in the process environment always wins over every file.
  for (const [name, value] of Object.entries(options.processEnv)) {
    if (value !== undefined) {
      merged[name] = value;
      origin[name] = "process";
    }
  }
  const values: Record<string, string> = Object.create(null);
  const sources: Record<string, string> = Object.create(null);
  for (const [name, value] of Object.entries(merged)) {
    if (!name.startsWith(options.prefix)) continue;
    values[name] = value;
    sources[name] = origin[name]!;
  }
  return { values, sources };
}
