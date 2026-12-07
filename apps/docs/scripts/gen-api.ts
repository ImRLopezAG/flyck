/**
 * Generates content/docs/reference/*.mdx from the public entry points of `flyck` and every
 * `@flyck/*` package in the workspace.
 *
 * Reads each packages/<name>/package.json `exports` and follows each subpath's source entry
 * (read-only). For every exported name it records whether it is a type or a value,
 * its declaration kind, and the first sentence of its JSDoc comment. The output is
 * committed so the docs build does not depend on this script.
 *
 * Run with: bun run gen:api (from apps/docs)
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const docsRoot = resolve(import.meta.dirname, "..");
const packagesRoot = resolve(docsRoot, "../../packages");
let routerRoot = resolve(packagesRoot, "flyck");
const outDir = join(docsRoot, "content/docs/reference");

interface ExportEntry {
  name: string;
  isType: boolean;
  kind: string;
  summary: string;
  file: string;
}

const EXTENSIONS = [".ts", ".tsx", "/index.ts", "/index.tsx"];

function resolveModule(fromFile: string, specifier: string): string | undefined {
  if (!specifier.startsWith(".")) return undefined;
  const base = resolve(dirname(fromFile), specifier).replace(/\.(c?js|d\.ts)$/, "");
  if (existsSync(base) && /\.tsx?$/.test(base)) return base;
  for (const ext of EXTENSIONS) if (existsSync(base + ext)) return base + ext;
  return undefined;
}

/** Maps a `dist/**.d.ts` or `src/**.ts` export target to its source entry. */
function sourceFor(target: string): string | undefined {
  const path = target.replace(/^\.\/dist\//, "./src/").replace(/\.d\.ts$/, "");
  return resolveModule(join(routerRoot, "package.json"), path);
}

function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/** Finds the declaration of `name` in `file`, returning its kind and JSDoc summary. */
function describe(file: string, name: string): { kind: string; summary: string } | undefined {
  const code = readFileSync(file, "utf8");
  const declaration = new RegExp(
    String.raw`(\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\s*)?export\s+(?:declare\s+)?(?:default\s+)?(?:async\s+)?(function\*?|const|let|class|interface|type|enum|abstract\s+class)\s+${name}\b`,
  );
  const match = declaration.exec(code);
  if (!match) return undefined;
  const doc = (match[2] ?? "")
    .split("\n")
    .map((line) => line.replace(/^\s*\*\s?/, "").trim())
    .filter((line) => line && !line.startsWith("@"))
    .join(" ");
  const summary = doc.split(/(?<=\.)\s/)[0] ?? "";
  return { kind: match[3]!.replace(/\s+/g, " ").replace("function*", "function"), summary };
}

/** Finds where `name` is declared, following re-exports inside the router package. */
function locate(
  file: string,
  name: string,
  seen = new Set<string>(),
): { file: string; kind: string; summary: string } | undefined {
  if (seen.has(file)) return undefined;
  seen.add(file);
  const found = describe(file, name);
  if (found) return { file, ...found };
  const code = stripComments(readFileSync(file, "utf8"));
  for (const m of code.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
    for (const part of m[1]!.split(",")) {
      const [orig, alias] = part
        .replace(/^\s*type\s+/, "")
        .trim()
        .split(/\s+as\s+/);
      if ((alias ?? orig) === name && orig) {
        const target = resolveModule(file, m[2]!);
        if (target) return locate(target, orig, seen);
      }
    }
  }
  for (const m of code.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
    for (const part of m[1]!.split(",")) {
      const [orig, alias] = part
        .replace(/^\s*type\s+/, "")
        .trim()
        .split(/\s+as\s+/);
      if ((alias ?? orig) === name && orig) {
        const target = resolveModule(file, m[2]!);
        if (target) return locate(target, orig, seen);
      }
    }
  }
  for (const m of code.matchAll(/export\s+(?:type\s+)?\*\s+from\s*["']([^"']+)["']/g)) {
    const target = resolveModule(file, m[1]!);
    if (target) {
      const hit = locate(target, name, seen);
      if (hit) return hit;
    }
  }
  return undefined;
}

function collect(file: string, seen = new Set<string>()): ExportEntry[] {
  if (seen.has(file)) return [];
  seen.add(file);
  const code = stripComments(readFileSync(file, "utf8"));
  const entries: ExportEntry[] = [];
  const add = (name: string, isType: boolean, origin: string | undefined, originalName = name) => {
    const hit = origin ? locate(origin, originalName) : locate(file, name);
    entries.push({
      name,
      isType: isType || /^(interface|type)$/.test(hit?.kind ?? ""),
      kind: hit?.kind ?? (origin ? "re-export" : "export"),
      summary: hit?.summary ?? "",
      file: relative(routerRoot, hit?.file ?? origin ?? file),
    });
  };

  for (const m of code.matchAll(/^export\s+(type\s+)?\{([^}]*)\}(?:\s*from\s*["']([^"']+)["'])?/gm)) {
    const origin = m[3] ? resolveModule(file, m[3]) : undefined;
    const external = m[3] && !origin ? m[3] : undefined;
    for (const raw of m[2]!.split(",")) {
      const part = raw.trim();
      if (!part) continue;
      const isType = Boolean(m[1]) || part.startsWith("type ");
      const [orig, alias] = part.replace(/^type\s+/, "").split(/\s+as\s+/);
      const name = (alias ?? orig)!.trim();
      if (name === "default") continue;
      if (external) {
        entries.push({ name, isType, kind: "re-export", summary: `Re-exported from \`${external}\`.`, file: external });
      } else add(name, isType, origin ?? file, orig!.trim());
    }
  }
  for (const m of code.matchAll(/^export\s+(type\s+)?\*\s+from\s*["']([^"']+)["']/gm)) {
    const target = resolveModule(file, m[2]!);
    if (!target) continue;
    const nested = collect(target, seen);
    entries.push(...(m[1] ? nested.map((item) => ({ ...item, isType: true })) : nested));
  }
  for (const m of code.matchAll(
    /^export\s+(?:declare\s+)?(?:async\s+)?(function\*?|const|let|class|interface|type|enum|abstract\s+class)\s+([A-Za-z_$][\w$]*)/gm,
  )) {
    add(m[2]!, false, undefined);
  }
  for (const m of code.matchAll(/^export\s+default\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm)) {
    const hit = describe(file, m[1]!);
    entries.push({
      name: `default (${m[1]})`,
      isType: false,
      kind: "default function",
      summary: hit?.summary ?? "",
      file: relative(routerRoot, file),
    });
  }
  return entries;
}

/** The reference page of one entry point: the core keeps its short slugs, a package's are prefixed. */
function slugFor(packageName: string, subpath: string): string {
  const rest = subpath === "." ? "" : subpath.slice(2).replace(/\//g, "-");
  if (packageName === "flyck") return rest === "" ? "flyck" : rest;
  const short = packageName.replace("@flyck/", "");
  return rest === "" ? short : `${short}-${rest}`;
}

/** Entry points that are plumbing for the build, not API a user imports. */
const SKIPPED_SUBPATHS = new Set(["./package.json", "./register", "./cli", "./entry"]);

/** Entry points that are not public API in any package: the core's private surface for its own packages. */
const PRIVATE_SUBPATHS = new Set(["./internal"]);

/** Test-only entry points (`@flyck/testing` and every `testing` subpath), listed apart from the public API. */
const isTestingEntry = (packageName: string, subpath: string) =>
  packageName === "@flyck/testing" || subpath === "./testing" || subpath.endsWith("/testing");

function escapeCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/[{}<>]/g, (c) => `&#${c.charCodeAt(0)};`);
}

interface PackageJson {
  name: string;
  exports: Record<string, string | { types?: string; import?: string }>;
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const workspacePackages = readdirSync(packagesRoot)
  .map((folder) => join(packagesRoot, folder, "package.json"))
  .filter((file) => existsSync(file))
  .map((file) => ({ folder: dirname(file), json: JSON.parse(readFileSync(file, "utf8")) as PackageJson }))
  .filter(({ json }) => json.name === "flyck" || json.name.startsWith("@flyck/"))
  .sort((a, b) =>
    a.json.name === "flyck" ? -1 : b.json.name === "flyck" ? 1 : a.json.name.localeCompare(b.json.name),
  );

const pages: string[] = [];
const indexRows: string[] = [];
const testingPages: string[] = [];
const testingRows: string[] = [];
for (const { folder, json: pkg } of workspacePackages) {
  routerRoot = folder;
  const folderName = relative(packagesRoot, folder);
  for (const [subpath, target] of Object.entries(pkg.exports ?? {})) {
    if (pkg.name !== "flyck" ? SKIPPED_SUBPATHS.has(subpath) : subpath === "./package.json") continue;
    if (PRIVATE_SUBPATHS.has(subpath)) continue;
    const testing = isTestingEntry(pkg.name, subpath);
    const types = typeof target === "string" ? target : (target.types ?? target.import);
    if (!types) continue;
    const entry = sourceFor(types) ?? sourceFor(types.replace(/^\.\/dist\/flyck\//, "./dist/"));
    if (!entry) continue;
    const importPath = subpath === "." ? pkg.name : `${pkg.name}/${subpath.slice(2)}`;
    const unique = new Map<string, ExportEntry>();
    for (const item of collect(entry)) if (!unique.has(item.name)) unique.set(item.name, item);
    const items = [...unique.values()].sort((a, b) => a.name.localeCompare(b.name));
    const values = items.filter((item) => !item.isType);
    const typeItems = items.filter((item) => item.isType);
    const mocks = items.filter((item) => /^mock[A-Z]/.test(item.name));
    if (!testing && mocks.length > 0)
      throw new Error(
        `${importPath} exports test doubles (${mocks.map((item) => item.name).join(", ")}) as public API.`,
      );
    const slug = slugFor(pkg.name, subpath);
    (testing ? testingPages : pages).push(slug);
    (testing ? testingRows : indexRows).push(
      `| [\`${importPath}\`](/docs/reference/${slug}) | ${values.length} | ${typeItems.length} |`,
    );

    const table = (list: ExportEntry[]) =>
      list.length === 0
        ? "None.\n"
        : [
            "| Name | Kind | Summary | Source |",
            "| --- | --- | --- | --- |",
            ...list.map(
              (item) =>
                `| \`${item.name}\` | ${item.kind} | ${escapeCell(item.summary)} | \`${item.file.startsWith("src") ? `packages/${folderName}/${item.file}` : item.file}\` |`,
            ),
          ].join("\n") + "\n";

    writeFileSync(
      join(outDir, `${slug}.mdx`),
      `---
title: "${importPath}"
description: Exports of the ${importPath} entry point, generated from its source.
---

{/* Generated by apps/docs/scripts/gen-api.ts. Do not edit by hand. */}

Generated from \`packages/${folderName}/${relative(folder, entry)}\`. Summaries are the first sentence of each export's doc comment.
${testing ? "\nThis is a testing utility for unit tests and harnesses. It is not part of the app's runtime API; don't import it from app code.\n" : ""}${items.length === 0 ? "\nThis entry point has no named exports. Importing it runs its module for its side effects (the app entry, or the devtools browser page).\n" : ""}
\`\`\`ts
import { /* ... */ } from "${importPath}";
\`\`\`

## Values

${table(values)}
## Types

${table(typeItems)}`,
    );
  }
}

writeFileSync(
  join(outDir, "index.mdx"),
  `---
title: API reference
description: Every public entry point of flyck and the @flyck packages, and what each exports.
---

{/* Generated by apps/docs/scripts/gen-api.ts. Do not edit by hand. */}

This reference is generated from the \`exports\` map of \`flyck\` and of each \`@flyck/*\` package, and the source each entry point re-exports. It lists names, kinds and doc-comment summaries. The build-only \`register\`, \`cli\` and \`entry\` subpaths of the packages are left out, and so is \`flyck/internal\`, which is not public API. For usage, follow the guide pages.

| Entry point | Values | Types |
| --- | --- | --- |
${indexRows.join("\n")}

## Testing utilities

These entry points are for unit tests and harnesses only. Don't import them from app code.

| Entry point | Values | Types |
| --- | --- | --- |
${testingRows.join("\n")}
`,
);
writeFileSync(
  join(outDir, "meta.json"),
  `${JSON.stringify({ title: "API reference", pages: ["index", ...pages, "---Testing utilities---", ...testingPages] }, null, 2)}\n`,
);
console.log(`Wrote ${pages.length} reference pages to ${relative(process.cwd(), outDir)}`);
