import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, resolve } from "node:path";

/** One tsconfig `paths` pattern, with its targets as absolute paths. */
export interface AliasPattern {
  prefix: string;
  suffix: string;
  wildcard: boolean;
  /** Absolute target templates; `*` stands for the matched part. */
  targets: string[];
}

/**
 * Parses tsconfig's JSON with comments and trailing commas. A `/*` comment that is never closed
 * throws, naming `file` when given, as TypeScript reports it rather than reading on.
 */
export function parseJsonc(text: string, file = "tsconfig.json"): unknown {
  let out = "";
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (char === '"') {
      const start = index;
      for (index++; index < text.length && text[index] !== '"'; index++) if (text[index] === "\\") index++;
      out += text.slice(start, index + 1);
    } else if (char === "/" && text[index + 1] === "/") {
      while (index < text.length && text[index] !== "\n") index++;
      out += "\n";
    } else if (char === "/" && text[index + 1] === "*") {
      const end = text.indexOf("*/", index + 2);
      if (end === -1) throw new SyntaxError(`${file}: the /* comment at offset ${index} is never closed`);
      index = end + 1;
    } else if (char === "}" || char === "]") {
      // A trailing comma, outside any string; comments are already gone from `out`.
      out = out.replace(/,(\s*)$/, "$1") + char;
    } else {
      out += char;
    }
  }
  return JSON.parse(out);
}

interface CompilerPaths {
  paths?: { value: Record<string, string[]>; directory: string };
  baseUrl?: string;
}

function resolveExtends(directory: string, specifier: string): string | undefined {
  if (specifier.startsWith(".") || isAbsolute(specifier)) {
    const path = resolve(directory, specifier);
    for (const candidate of [path, `${path}.json`, join(path, "tsconfig.json")]) {
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    }
    return undefined;
  }
  const require = createRequire(join(directory, "tsconfig.json"));
  for (const candidate of [specifier, `${specifier}.json`, `${specifier}/tsconfig.json`]) {
    try {
      return require.resolve(candidate);
    } catch {
      // Try the next form.
    }
  }
  return undefined;
}

function readConfig(file: string, seen: Set<string>): CompilerPaths {
  if (seen.has(file) || !existsSync(file)) return {};
  seen.add(file);
  const directory = dirname(file);
  const config = parseJsonc(readFileSync(file, "utf8"), file) as {
    extends?: string | string[];
    compilerOptions?: { paths?: Record<string, string[]>; baseUrl?: string };
  };
  const result: CompilerPaths = {};
  const parents = config.extends === undefined ? [] : [config.extends].flat();
  // Later parents override earlier ones, and the config itself overrides them all. `seen` holds
  // only this config's ancestors, so a base two parents share is read for each of them.
  for (const parent of parents) {
    const path = resolveExtends(directory, parent);
    if (path !== undefined) Object.assign(result, readConfig(path, new Set(seen)));
  }
  const options = config.compilerOptions ?? {};
  if (options.baseUrl !== undefined) result.baseUrl = resolve(directory, options.baseUrl);
  if (options.paths !== undefined) result.paths = { value: options.paths, directory };
  return result;
}

/**
 * The compilerOptions keys the app's tsconfig.json sets, itself or through `extends`
 * (comments ignored), or undefined when the file can't be parsed.
 */
export function readCompilerOptionKeys(root: string): Set<string> | undefined {
  const keys = new Set<string>();
  const visit = (file: string, seen: Set<string>) => {
    if (seen.has(file) || !existsSync(file)) return;
    seen.add(file);
    const config = parseJsonc(readFileSync(file, "utf8"), file) as {
      extends?: string | string[];
      compilerOptions?: Record<string, unknown>;
    };
    for (const parent of config.extends === undefined ? [] : [config.extends].flat()) {
      const path = resolveExtends(dirname(file), parent);
      if (path !== undefined) visit(path, seen);
    }
    for (const key of Object.keys(config.compilerOptions ?? {})) keys.add(key);
  };
  try {
    visit(join(root, "tsconfig.json"), new Set());
  } catch {
    return undefined;
  }
  return keys;
}

/** The `paths` patterns of the app's tsconfig.json, following `extends`. */
export function readTsconfigPaths(root: string): AliasPattern[] {
  const { paths, baseUrl } = readConfig(join(root, "tsconfig.json"), new Set());
  if (paths === undefined) return [];
  const base = baseUrl ?? paths.directory;
  // TypeScript prefers an exact pattern, then the wildcard pattern with the longest prefix.
  const prefixLength = (pattern: string) => (pattern.includes("*") ? pattern.indexOf("*") : Infinity);
  const entries = Object.entries(paths.value).sort(([a], [b]) => prefixLength(b) - prefixLength(a));
  return entries.map(([pattern, targets]) => {
    const star = pattern.indexOf("*");
    return {
      prefix: star === -1 ? pattern : pattern.slice(0, star),
      suffix: star === -1 ? "" : pattern.slice(star + 1),
      wildcard: star !== -1,
      targets: targets.map((target) => resolve(base, target)),
    };
  });
}

/** The absolute paths an aliased import could mean, or undefined when no pattern matches it. */
export function expandAlias(patterns: readonly AliasPattern[], source: string): string[] | undefined {
  for (const pattern of patterns) {
    if (!pattern.wildcard) {
      if (source === pattern.prefix) return pattern.targets;
      continue;
    }
    if (source.length < pattern.prefix.length + pattern.suffix.length) continue;
    if (!source.startsWith(pattern.prefix) || !source.endsWith(pattern.suffix)) continue;
    const matched = source.slice(pattern.prefix.length, source.length - pattern.suffix.length);
    // A function, so `$&` or `$'` in the import isn't read as a replacement pattern.
    return pattern.targets.map((target) => target.replace("*", () => matched));
  }
  return undefined;
}
