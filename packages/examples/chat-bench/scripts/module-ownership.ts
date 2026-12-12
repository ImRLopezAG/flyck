// Checks that every file in a `modules/` folder under src/app sits where its importers put it.
//
// A route reaches a file when it imports it directly or through other non-route files (type-only
// imports count). The file belongs in the modules folder of the deepest route that contains every
// route reaching it: `__root.tsx` and `route.tsx` own their folder, and any other route file
// `dir/name.tsx` owns `dir/name/`. Files reached from an app-wide entry (the router, the app entry,
// or a plugin entry in app.json) belong at the root. Inside a modules folder, files go in
// hooks/, store/, components/ or helpers/, with kebab-case names. A file in src/lib/ or
// src/components/ that only one route subtree reaches belongs in that route's modules folder.
//
// Run `bun scripts/module-ownership.ts` for the report; it exits 1 on any violation.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

export interface Placement {
  file: string;
  importers: string[];
  routes: string[];
  appWide: string[];
  home: string;
  reason: string;
}

const APP_WIDE_FOLDER = /^(lib|components)\//;
const KINDS = new Set(["hooks", "store", "components", "helpers"]);
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*(\.(ios|android))?(\.test)?\.(tsx?)$/;
const EXTENSIONS = [".ts", ".tsx", ".ios.tsx", ".android.tsx", ".ios.ts", ".android.ts", "/index.ts", "/index.tsx"];
const IMPORT =
  /(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".gen.ts"))
    .map((entry) => join(entry.parentPath, entry.name));
}

function describeHome(file: string, appWide: string[], routes: string[], home: string): string {
  if (appWide.includes(file)) return "an app-wide entry itself";
  if (appWide.length > 0) return `reached from app-wide ${appWide.join(", ")}`;
  if (routes.length === 0) return "no route reaches it";
  if (routes.length === 1) return `only ${routes[0]} reaches it`;
  if (home !== "app") return `shared by routes under ${home}/`;
  return routes.includes("app/__root.tsx") ? "the root route reaches it" : "routes in unrelated subtrees share it";
}

function pluginEntries(app: string, src: string): string[] {
  const config = JSON.parse(readFileSync(join(app, "app.json"), "utf8"));
  const found: string[] = [];
  for (const plugin of config.bundler?.plugins ?? []) {
    if (!Array.isArray(plugin)) continue;
    for (const value of Object.values(plugin[1] ?? {})) {
      if (typeof value === "string" && /\.tsx?$/.test(value) && existsSync(join(src, value)))
        found.push(join(src, value));
    }
  }
  return found;
}

export function placements(app: string): Placement[] {
  const src = join(app, "src");
  const files = sourceFiles(src);
  const rel = (path: string) => relative(src, path);
  const inModules = (path: string) => /(^|\/)modules\//.test(rel(path));
  const isRoute = (path: string) => rel(path).startsWith("app/") && !inModules(path);

  const imports = new Map<string, Set<string>>();
  const importedBy = new Map<string, string[]>();
  for (const file of files) {
    const found = new Set<string>();
    for (const match of readFileSync(file, "utf8").matchAll(IMPORT)) {
      const spec = match[1] ?? match[2];
      const base = spec.startsWith("@/")
        ? join(src, spec.slice(2))
        : spec.startsWith(".")
          ? resolve(dirname(file), spec)
          : undefined;
      if (!base) continue;
      if (existsSync(base) && statSync(base).isFile()) found.add(base);
      for (const extension of EXTENSIONS) if (existsSync(base + extension)) found.add(base + extension);
    }
    found.delete(file);
    imports.set(file, found);
    for (const dep of found) importedBy.set(dep, [...(importedBy.get(dep) ?? []), rel(file)]);
  }

  const reachedBy = new Map<string, Set<string>>();
  const visit = (consumer: string, from: string, seen: Set<string>) => {
    for (const dep of imports.get(from) ?? []) {
      if (isRoute(dep) || seen.has(dep)) continue;
      seen.add(dep);
      if (!reachedBy.has(dep)) reachedBy.set(dep, new Set());
      reachedBy.get(dep)!.add(consumer);
      visit(consumer, dep, seen);
    }
  };
  for (const file of files) if (isRoute(file)) visit(rel(file), file, new Set());
  const entries = [
    ...["router.ts", "router.tsx", "index.tsx"].map((name) => join(src, name)).filter(existsSync),
    ...pluginEntries(app, src),
  ];
  for (const entry of entries) {
    if (!reachedBy.has(entry)) reachedBy.set(entry, new Set());
    reachedBy.get(entry)!.add(`app-wide:${rel(entry)}`);
    visit(`app-wide:${rel(entry)}`, entry, new Set([entry]));
  }

  const scope = (route: string) => {
    const dir = dirname(route);
    const name = route.slice(dir.length + 1).replace(/(\.(ios|android))?\.tsx?$/, "");
    return name === "route" || name === "__root" ? dir : join(dir, name);
  };
  const commonFolder = (dirs: string[]) => {
    const parts = dirs.map((dir) => dir.split("/"));
    const shared: string[] = [];
    for (let i = 0; parts.every((p) => p[i] !== undefined && p[i] === parts[0][i]); i++) shared.push(parts[0][i]);
    return shared.join("/");
  };

  return files
    .filter((file) => inModules(file) || APP_WIDE_FOLDER.test(rel(file)))
    .map((file) => {
      const consumers = [...(reachedBy.get(file) ?? [])].sort();
      const appWide = consumers.filter((c) => c.startsWith("app-wide:")).map((c) => c.slice("app-wide:".length));
      const routes = consumers.filter((c) => !c.startsWith("app-wide:"));
      const home = appWide.length > 0 || routes.length === 0 ? "app" : commonFolder(routes.map(scope));
      const reason = describeHome(rel(file), appWide, routes, home);
      const importers = (importedBy.get(file) ?? []).sort();
      return { file: rel(file), importers, routes, appWide, home, reason };
    })
    .sort((a, b) => a.file.localeCompare(b.file));
}

export function violations(list: Placement[]): string[] {
  const problems: string[] = [];
  for (const p of list) {
    if (APP_WIDE_FOLDER.test(p.file)) {
      if (p.home !== "app") problems.push(`${p.file}: belongs in ${p.home}/modules/ (${p.reason})`);
      continue;
    }
    const [folder, inside] = p.file.split("/modules/");
    const parts = inside.split("/");
    const name = parts.at(-1)!;
    if (folder !== p.home) problems.push(`${p.file}: belongs in ${p.home}/modules/ (${p.reason})`);
    if (parts.length !== 2)
      problems.push(`${p.file}: not directly inside a hooks/, store/, components/ or helpers/ folder`);
    else if (!KINDS.has(parts[0]))
      problems.push(`${p.file}: "${parts[0]}" is not one of hooks, store, components, helpers`);
    if (!KEBAB.test(name)) problems.push(`${p.file}: file name is not kebab-case`);
  }
  return problems;
}

if (import.meta.main) {
  const app = resolve(import.meta.dirname, "..");
  const list = placements(app);
  for (const p of list) {
    const where = p.home === "app" && APP_WIDE_FOLDER.test(p.file) ? "stays app-wide" : `${p.home}/modules/`;
    console.log(`${p.file}\n  home: ${where} (${p.reason})\n  imported by: ${p.importers.join(", ")}`);
  }
  const problems = violations(list);
  if (problems.length > 0) {
    console.error(`\n${problems.length} misplaced:\n${problems.join("\n")}`);
    process.exit(1);
  }
  console.log(`\n${list.length} files, all where their importers put them.`);
}
