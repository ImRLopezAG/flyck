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
  /^\s*(?:export\s+)?([\w.-]+)\s*=\s*('(?:\\'|[^'])*'|"(?:\\"|[^"])*"|`(?:\\`|[^`])*`|[^#\r\n]*)?\s*(?:#.*)?$/gm;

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
  const merged: Record<string, string> = {};
  for (const name of envFileNames(options.mode, options.platform)) {
    const path = join(options.root, name);
    if (existsSync(path)) Object.assign(merged, parseEnv(readFileSync(path, "utf8")));
  }
  for (const [name, value] of Object.entries(options.processEnv)) {
    if (value !== undefined) merged[name] = value;
  }
  const values: Record<string, string> = {};
  for (const [name, value] of Object.entries(merged)) {
    if (name.startsWith(options.prefix)) values[name] = value;
  }
  return values;
}
